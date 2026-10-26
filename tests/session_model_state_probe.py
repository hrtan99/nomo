#!/usr/bin/env python3
"""Pure combined-state contracts; Etas owns validation, mapping and admission."""
from copy import deepcopy
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time

from normal_graph_identity import digest, verify_cli
from session_state_probe import record, event, reference

ROOT = Path(__file__).resolve().parent.parent
ALLOWED = ['docs/a.txt', 'docs/b.txt']
CAPS = record('Caps', steps=6, turn_steps=3, attempts=4, tokens=8192, scan_bytes=8192)
TURN = record('Limits', steps=3, calls=2, tokens=4096, scan=4096)


def render(value):
    if isinstance(value, tuple):
        kind, fields = value
        return kind + ' { ' + ', '.join(k + ' = ' + render(v) for k, v in fields.items()) + ' }'
    if isinstance(value, list):
        return '[' + ', '.join(map(render, value)) + ']'
    return json.dumps(value, ensure_ascii=False)


def session(events, spent, calls, tools):
    return record('Session', history=record('State', events=events,
        characters=sum(len(item[1]['name']) + len(item[1]['text']) for item in events),
        spent=spent, stopped=False), calls=calls, tokens=calls * 2048, tools=tools, scan=tools * 4096)


FIRST = session([event(text='Q'), event('model', 'text', 'qwen', ''),
    event('model', 'request', 'read', '["read","docs/a.txt"]'),
    event('tool', 'complete', 'read', 'complete: alpha'), event('model', 'text', 'qwen', ''),
    event('assistant', 'final', '', 'alpha')], 3, 2, 1)
SECOND = session(FIRST[1]['history'][1]['events'] + [event(text='R'), event('model', 'text', 'qwen', ''),
    event('assistant', 'final', '', 'remembered alpha')], 4, 3, 1)


def main():
    cli = verify_cli()
    evidence = Path(tempfile.mkdtemp(prefix='model-state-', dir=os.environ['NOMO_TEST_EVIDENCE']))
    print('EVIDENCE ' + str(evidence), flush=True)
    names = ['conversation.es', 'text.es', 'session_state.es', 'store_record.es', 'bundle_codec.es',
             'model_tool_contract.es', 'path_policy.es', 'model_session_state.es', 'model_session_mapping.es', 'model_session_args.es']
    source = evidence / 'project/src/nomo'
    source.mkdir(parents=True)
    before = {name: digest(ROOT / 'src/nomo' / name) for name in names}
    for name in names:
        shutil.copyfile(ROOT / 'src/nomo' / name, source / name)
    observers = [Path(__file__), ROOT / 'tests/normal_graph_identity.py', ROOT / 'tests/session_state_probe.py']
    observer_before = {str(p.relative_to(ROOT)): digest(p) for p in observers}
    for path in observers:
        retained = evidence / 'repository-inputs' / path.relative_to(ROOT)
        retained.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, retained)
    app = source.parent / 'app/main.es'
    app.parent.mkdir()
    cases = []
    common = f'''let base = seed(); let prior = full(base); let default_turn = {render(TURN)}; let second_turn = {render(SECOND)};
        let requested = Request {{ session_id = "s", mode = "model-tool", binding = "binding", caps = default_caps() }};'''

    def add(label, body):
        cases.append((label, common + body))

    def expect(expression, success):
        prefix = ''
        serial = 0
        while found := re.search(r'\b[A-Z][A-Za-z]+ \{', expression):
            begin, cursor = found.start(), found.end()
            depth, quoted, escaped = 1, False, False
            while depth:
                char = expression[cursor]
                if quoted:
                    if escaped:
                        escaped = False
                    elif char == '\\':
                        escaped = True
                    elif char == '"':
                        quoted = False
                elif char == '"':
                    quoted = True
                elif char == '{':
                    depth += 1
                elif char == '}':
                    depth -= 1
                cursor += 1
            name = 'argument_' + str(serial)
            prefix += 'let ' + name + ' = ' + expression[begin:cursor] + '; '
            expression = expression[:begin] + name + expression[cursor:]
            serial += 1
        return prefix + 'match ' + expression + ' { ' + ('Ok(_) => {}, Err(_) => { abort("valid refused"); }' if success else
            'Err(_) => {}, Ok(_) => { abort("invalid accepted"); }') + ' };'

    for value in [-1, 0, 1, 4, 16, 2048, 4096, 6144, 8191, 8192, 8193, 2147483647]:
        expected = max(0, min(value, 8192))
        add('bounded_size_saturation_' + str(value),
            f'if bounded_size({value}) != {expected} {{ abort("bounded conversion saturation changed"); }}')

    add('valid_first_actual_result_associations', expect('check(base, prior, requested)', True))
    add('direct_final_preserves_prefix_cumulative_ledgers', f'''
        let admitted = match plan(base, prior, requested, {render(ALLOWED)}, default_turn, "R") {{ Ok(v) => v, Err(_) => {{ abort("plan refused"); }} }};
        if admitted.reserved.steps != 6 || admitted.reserved.calls != 4 || admitted.reserved.tokens != 8192 || admitted.reserved.scan != 8192 {{ abort("absolute bound wrong"); }}
        let result = match settled(admitted, second_turn, 0, 1, "b") {{ Ok(v) => v, Err(_) => {{ abort("settlement refused"); }} }};
        let saved = with_events(result.row.snapshot, {render(SECOND[1]['history'][1]['events'])});
        if saved.generation != 1 || saved.history.spent != 4 || saved.ledger.attempts != 3 || saved.ledger.tokens != 6144 || saved.ledger.scan_bytes != 4096 ||
            saved.operations[0] != prior.operations[0] || saved.references[2] != prior.references[2] || saved.original_caps != prior.original_caps {{ abort("prefix/ledger changed"); }}
        {expect('check(result, saved, requested)', True)}''')

    for label, caps, turn, admitted in [
        ('higher_caps_clamped', CAPS, TURN, True),
        ('one_step_call_exact_remaining', record('Caps', steps=4, turn_steps=1, attempts=3, tokens=6144, scan_bytes=4096), record('Limits', steps=1, calls=1, tokens=2048, scan=0), True),
        ('spent_steps_exhausted', record('Caps', steps=3, turn_steps=3, attempts=4, tokens=8192, scan_bytes=8192), TURN, False),
        ('spent_calls_exhausted', record('Caps', steps=6, turn_steps=3, attempts=2, tokens=8192, scan_bytes=8192), TURN, False),
        ('one_token_short', record('Caps', steps=6, turn_steps=3, attempts=4, tokens=6143, scan_bytes=8192), TURN, False),
        ('narrowed_scan_below_spending', record('Caps', steps=6, turn_steps=3, attempts=4, tokens=8192, scan_bytes=4095), TURN, False),
        ('no_new_scan_direct_final_allowed', record('Caps', steps=6, turn_steps=3, attempts=4, tokens=8192, scan_bytes=4096), TURN, True),
        ('zero_turn_calls', CAPS, record('Limits', steps=3, calls=0, tokens=4096, scan=4096), False),
        ('turn_token_2047', CAPS, record('Limits', steps=3, calls=2, tokens=2047, scan=4096), False)]:
        add(label, f'let limited = Request {{ session_id = "s", mode = "model-tool", binding = "binding", caps = {render(caps)} }};' +
            expect(f'plan(base, prior, limited, {render(ALLOWED)}, {render(turn)}, "R")', admitted))
    for allowed_names, success in [(['docs/a.txt'], True), (ALLOWED, True), (['missing.txt'], False), (['docs/a.txt', 'docs/a.txt'], False), ([], False)]:
        add('allowed_' + repr(allowed_names), expect(f'plan(base, prior, requested, {render(allowed_names)}, {render(TURN)}, "R")', success))
    for field, value in [('mode', 'stub'), ('binding', 'wrong'), ('session_id', 'wrong')]:
        fields = {'session_id': '"s"', 'mode': '"model-tool"', 'binding': '"binding"', 'caps': 'default_caps()'}
        fields[field] = json.dumps(value)
        req = 'Request { ' + ', '.join(k + ' = ' + v for k, v in fields.items()) + ' }'
        add('requested_' + field, expect(f'plan(base, prior, {req}, {render(ALLOWED)}, {render(TURN)}, "R")', False))

    snapshot_fields = ['format', 'session_id', 'generation', 'mode', 'binding', 'lifecycle', 'history',
                       'references', 'operations', 'original_caps', 'current_caps', 'ledger']
    def bad_saved(label, replacements):
        expression = 'Snapshot { ' + ', '.join(key + ' = ' + replacements.get(key, 'prior.' + key) for key in snapshot_fields) + ' }'
        add(label, f'''let bad = {expression};
            let changed = transition(base, published(pending(bad, "a")), base.reserved);
            {expect('check(changed, bad, requested)', False)}''')

    bad_saved('published_generation0_two_turns', {'history': render(SECOND[1]['history'])})
    bad_saved('published_generation1_one_turn', {'generation': '1'})
    bad_saved('unsupported_generation', {'generation': '2'})
    bad_saved('wrong_mode', {'mode': '"text-model"'})
    bad_saved('ledger_not_call_count', {'ledger': 'Ledger { attempts = 3, tokens = 6144, scan_bytes = 0, step_unit = "steps", attempt_unit = "attempts", token_unit = "total-input-output-tokens", scan_unit = "bytes" }'})
    for label, position, change in [('wrong_tool_name', 3, {'name': 'search'}), ('tool_without_selection', 2, {'kind': 'text', 'name': 'qwen', 'text': ''}),
                                   ('saved_action_outside_original_allowlist', 2, {'text': '["read","missing.txt"]'}),
                                   ('tool_selected_final', 2, {'text': '["final","alpha"]'}),
                                   ('attempt_body_not_request', 1, {'text': 'fabricated response'}),
                                   ('tool_result_attached_to_final', 3, {'role': 'assistant', 'kind': 'final', 'name': ''}),
                                   ('complete_kind_refused_body', 3, {'text': 'refused: alpha'}),
                                   ('saved_nonprintable_result', 3, {'text': 'complete: alpha\n'}),
                                   ('bare_complete_no_delimiter', 3, {'text': 'complete'}),
                                   ('display_body_257', 3, {'text': 'complete: ' + 'x' * 257})]:
        events = deepcopy(FIRST[1]['history'][1]['events'])
        events[position][1].update(change)
        state = deepcopy(FIRST[1]['history'])
        state[1].update(events=events, characters=sum(len(e[1]['name']) + len(e[1]['text']) for e in events))
        bad_saved(label, {'history': render(state)})
    for label, text in [('empty_complete_body', 'complete: '), ('colon_containing_body', 'complete: alpha: beta: '),
                        ('display_body_256', 'complete: ' + 'x' * 256)]:
        events = deepcopy(FIRST[1]['history'][1]['events'])
        events[3][1]['text'] = text
        state = deepcopy(FIRST[1]['history'])
        state[1].update(events=events, characters=sum(len(e[1]['name']) + len(e[1]['text']) for e in events))
        expression = 'Snapshot { ' + ', '.join(key + ' = ' + (render(state) if key == 'history' else 'prior.' + key)
                                             for key in snapshot_fields) + ' }'
        add(label, f'let saved = {expression}; let changed = transition(base, published(pending(saved, "a")), base.reserved); ' +
            expect('check(changed, saved, requested)', True))
    for label, position, ref in [('model_outcome_moved_to_tool', 2, reference()), ('tool_as_model_outcome', 3, reference('model-attempt-1', 'outcome')),
                                 ('final_wrong_operation', 5, reference('tool-dispatch-3', 'outcome')), ('model_request_missing', 1, reference())]:
        refs = [reference(), reference('model-attempt-1', 'request'), reference('model-attempt-1', 'outcome'),
                reference('tool-dispatch-3', 'outcome'), reference('model-attempt-4', 'request'), reference('model-attempt-4', 'outcome')]
        refs[position] = ref
        bad_saved(label, {'references': render(refs)})
    for phase in ['fenced', 'admitted', 'pending', 'other']:
        add('phase_' + phase, f'let row = Record {{ format = 1, phase = "{phase}", save_id = base.row.save_id, session_key = base.row.session_key, snapshot = base.row.snapshot }}; '
            'let changed = transition(base, row, base.reserved); ' + expect('check(changed, prior, requested)', False))
    for label, limits, original in [('original_calls', record('Limits', steps=3, calls=1, tokens=4096, scan=4096), True),
            ('original_tokens', record('Limits', steps=3, calls=2, tokens=2048, scan=4096), True),
            ('original_scan', record('Limits', steps=3, calls=2, tokens=4096, scan=0), True),
            ('current_calls', record('Limits', steps=3, calls=1, tokens=4096, scan=4096), False),
            ('current_tokens', record('Limits', steps=3, calls=2, tokens=2048, scan=4096), False),
            ('current_scan', record('Limits', steps=3, calls=2, tokens=4096, scan=0), False)]:
        fields = {'format': 'base.format', 'row': 'base.row', 'initial_save': 'base.initial_save',
                  'original_allowed': 'base.original_allowed', 'allowed': 'base.allowed',
                  'original_turn': render(limits) if original else 'base.original_turn', 'turn': render(limits), 'reserved': 'base.reserved'}
        expression = 'ModelRecord { ' + ', '.join(k + ' = ' + v for k, v in fields.items()) + ' }'
        add('saved_per_turn_' + label, f'let changed = {expression}; ' + expect('check(changed, prior, requested)', False))
    add('narrow_latest_does_not_reject_old_three_step_turn', f'''
        let caps = Caps {{ steps = 5, turn_steps = 1, attempts = 3, tokens = 6144, scan_bytes = 4096 }};
        let turn = Limits {{ steps = 1, calls = 1, tokens = 2048, scan = 0 }};
        let narrowed = Request {{ session_id = "s", mode = "model-tool", binding = "binding", caps = caps }};
        let admitted = match plan(base, prior, narrowed, ["docs/a.txt"], turn, "R") {{ Ok(v) => v, Err(_) => {{ abort("narrowed plan refused"); }} }};
        let outcome = match settled(admitted, second_turn, 0, 1, "b") {{ Ok(v) => v, Err(_) => {{ abort("narrowed successor refused"); }} }};
        let saved = with_events(outcome.row.snapshot, second_turn.history.events);
        {expect('check(outcome, saved, narrowed)', True)}''')
    envelope_fields = ['format', 'row', 'initial_save', 'original_allowed', 'allowed', 'original_turn', 'turn', 'reserved']
    changed_envelope = 'ModelRecord { ' + ', '.join(k + ' = ' + ('["docs/b.txt"]' if k == 'allowed' else 'base.' + k) for k in envelope_fields) + ' }'
    add('latest_saved_selection_must_use_current_allowlist', f'let changed = {changed_envelope}; ' + expect('check(changed, prior, requested)', False))
    add('narrow_allowed_does_not_reject_old_excluded_result', f'''
        let admitted = match plan(base, prior, requested, ["docs/b.txt"], default_turn, "R") {{ Ok(v) => v, Err(_) => {{ abort("narrow allowed plan refused"); }} }};
        let outcome = match settled(admitted, second_turn, 0, 1, "b") {{ Ok(v) => v, Err(_) => {{ abort("old excluded result rejected"); }} }};
        let saved = with_events(outcome.row.snapshot, second_turn.history.events);
        {expect('check(outcome, saved, requested)', True)}''')
    for generation in [0, 1]:
        add('wrong_settlement_generation_' + str(generation), f'let admitted = match plan(base, prior, requested, {render(ALLOWED)}, default_turn, "R") {{ Ok(v) => v, Err(_) => {{ abort("plan refused"); }} }};' +
            expect(f'settled(admitted, {render(SECOND)}, 0, {generation}, "a")', False))
    for field, value in [('calls', 4), ('tokens', 8192), ('tools', 2), ('scan', 8192)]:
        changed = deepcopy(SECOND)
        changed[1][field] = value
        add('observed_' + field + '_contradiction', f'let admitted = match plan(base, prior, requested, {render(ALLOWED)}, default_turn, "R") {{ Ok(v) => v, Err(_) => {{ abort("plan refused"); }} }};' +
            expect(f'settled(admitted, {render(changed)}, 0, 1, "b")', False))
    valid = ['continue', '--session', 's', '--save', 'a', '--generation', '0', '--next-save', 'b', '--binding', 'binding', '--allow', 'docs/a.txt', '--input', 'R']
    for index, (arguments, okay) in enumerate([(valid, True), (valid + ['--scan', '4095'], True), (valid + ['--scan', '04095'], False),
        (valid + ['--calls', '5'], False), (valid + ['--turn-calls', '3'], False), (valid + ['--steps', '4'], False),
        (valid + ['--budget', '7'], False), (valid + ['--tokens', '8193'], False), (valid + ['--tokens', '-1'], False),
        (valid + ['--generation', '0'], False), (valid + ['--wat', '0'], False), (valid[:-1] + ['--generation'], True),
        (valid[:-1], False), ([], False)]):
        add('atomic_parser_' + str(index), expect('parse(' + render(arguments) + ')', okay))

    header = '''module app.main;
import nomo.conversation.{State, Event};
import nomo.session_state.{Snapshot, Request, Caps, Ledger, Operation, Reference};
import nomo.model_tool_contract.{Session, Limits};
import nomo.model_session_state.{ModelRecord, Reservation, default_caps, initialized, check, plan, transition, bounded_size};
import nomo.model_session_mapping.settled;
import nomo.model_session_args.parse;
import nomo.store_record.{Record, pending, published, with_events};
'''
    helpers = f'''flow seed() -> ModelRecord {{
        let created = initialized("s", "a", "binding", {render(ALLOWED)}, default_caps(), {render(TURN)});
        let requested = Request {{ session_id = "s", mode = "model-tool", binding = "binding", caps = default_caps() }};
        let default_turn = {render(TURN)}; let actual = {render(FIRST)};
        let admitted = match plan(created, created.row.snapshot, requested, {render(ALLOWED)}, default_turn, "Q") {{ Ok(v) => v, Err(_) => {{ abort("seed plan refused"); }} }};
        return match settled(admitted, actual, 0, 0, "a") {{ Ok(v) => v, Err(_) => {{ abort("seed settlement refused"); }} }};
    }}
    flow full(base: ModelRecord) -> Snapshot {{ return with_events(base.row.snapshot, {render(FIRST[1]['history'][1]['events'])}); }}
    '''
    def memory():
        return {name: Path('/sys/fs/cgroup/' + name).read_text() for name in
                ('memory.max', 'memory.peak', 'memory.events') if Path('/sys/fs/cgroup/' + name).exists()}
    result = {'status': 'running', 'sources_before': before, 'observer_inputs_before': observer_before,
              'commands': [], 'cases': [name for name, _ in cases], 'passed': [], 'memory_before': memory()}
    def save():
        (evidence / 'results.json').write_text(json.dumps(result, indent=2))
    try:
        for start in range(0, len(cases), 4):
            batch = cases[start:start + 4]
            fixture = header + helpers
            for i, (_, body) in enumerate(batch):
                fixture += f'flow case_{i}() -> unit {{ {body} }}\n'
            fixture += 'flow main(args: Array<string>) -> i32 { ' + ''.join(f'case_{i}(); ' for i in range(len(batch))) + 'return 0; }\n'
            app.write_text(fixture)
            retained = evidence / (str(start) + '.es')
            shutil.copyfile(app, retained)
            for verb, extra in [('check', ['--all']), ('effects', []), ('run', [])]:
                command = [str(cli), verb, str(source.parents[1]), *extra]
                item = {'command': command, 'fixture': retained.name, 'fixture_sha256': digest(retained),
                        'memory_before': memory()}
                result['commands'].append(item); save()
                started = time.monotonic()
                run = subprocess.run(command, capture_output=True, text=True, timeout=180)
                item.update(exit=run.returncode, stdout=run.stdout, stderr=run.stderr,
                            elapsed_seconds=time.monotonic() - started, memory_after=memory()); save()
                assert run.returncode == 0, (command, run.returncode, run.stderr[:4000], str(evidence))
                if verb == 'effects':
                    assert 'requested actions: []' in run.stdout, item
            result['passed'] += [name for name, _ in batch]; save()
            print('PASS pure batch ' + str(start), flush=True)
        result['sources_after'] = {name: digest(ROOT / 'src/nomo' / name) for name in names}
        result['observer_inputs_after'] = {name: digest(ROOT / name) for name in observer_before}
        assert result['sources_after'] == before and result['observer_inputs_after'] == observer_before
        result['status'] = 'passed'; save()
    except BaseException:
        result['status'] = 'failed'; save(); raise


if __name__ == '__main__':
    main()
