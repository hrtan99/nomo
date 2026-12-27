module nomo.application.harness.work;

import nomo.domain.harness.edit.{EditStage};
import nomo.application.editing.ports.EditOriginal;
import nomo.application.harness.ports.{DiagnosticOutput, HarnessProgress, LegacyEditStages, LegacyStringStages, WorkModelStages};
import nomo.application.harness.read.{AsciiContext, UnicodeContext, run_context_policy};
import nomo.domain.editing.{Confirmed, prepare_original, prepare_original_legacy};
import nomo.domain.harness.edit.{
    completed_context,
    context,
    decode_edit,
    decode_empty_edit,
    decode_plan,
    decode_work_edit,
    decode_work_plan,
    history_fallback_summary,
    history_summary_error,
    text_error,
    work_summary_error
};
import nomo.domain.harness.loop.{response_error, response_text};
import nomo.domain.harness.work.{
    Context,
    ExpandedWorkBudget,
    HighInputWorkBudget,
    HistoricalWorkBudget,
    LargeWorkBudget,
    WorkBudgetPolicy,
    WorkLedger,
    bump_edit_mode,
    collect,
    context_error,
    finish_evidence,
    fresh,
    ledger_error,
    native_budget,
    native_tokens
};
import nomo.domain.limits.{file_bytes, scan_i32};
import nomo.domain.sessions.work.{Completed, Failure, Pending, Summary, WorkRequest};
import nomo.domain.wire.json;
import std.text.{from_i32, from_usize};

// Stage observations are an application port.  Entry points decide how to
// render or inspect them without coupling this controller to Console effects.
public effect HarnessWorkStage {
    action write(name: string, state: WorkLedger) -> unit;
}

flow failed(state: WorkLedger, error: string) -> Result<Pending, Failure> {
    return Err(Failure {
        state,
        error
    });
}

flow progress(line: string) -> unit {
    perform HarnessProgress::write(line);
}

flow diagnostic(line: string) -> unit {
    perform DiagnosticOutput::write(line);
}

flow display(prefix: string, text: string) -> unit {
    match json([text]) {
        Ok(value) => progress(
            prefix
                + value
        ),
        Err(error) => abort(error),
    }
}

public flow historical_ledger_text(state: WorkLedger) -> string {
    return "LEDGER work steps=" + from_i32(state.read.steps + state.edit.steps) + "/13 calls="
        + from_i32(state.read.calls + state.edit.calls) + "/7 generation_allowance="
        + from_i32(state.read.tokens + state.edit.tokens) + "/47104 historical_native_allowance="
        + from_i32(native_tokens(state)) + "/196608";
}

public flow expanded_ledger_text(state: WorkLedger, wide: bool, high_input: bool) -> string {
    return "LEDGER work steps=" + from_i32(state.read.steps + state.edit.steps) + "/13 calls="
        + from_i32(state.read.calls + state.edit.calls) + "/7 generation_allowance="
        + from_i32(state.read.tokens + state.edit.tokens) + (if high_input {
        "/917504 native_configured=" + from_i32(native_budget(state)) + "/7340032"
    } else {
        if wide {
            "/286720 native_configured=" + from_i32(native_budget(state)) + "/2811008"
        } else {
            "/51200 native_configured=" + from_i32(native_budget(state)) + "/1335296"
        }
    }) + "; configured allowances are not measured usage";
}

public flow historical_stage(name: string, state: WorkLedger) -> unit {
    progress("STAGE " + name);
    progress(
        historical_ledger_text(state)
            + "; configured allowances are not measured usage; no persisted Model history or mutating resume"
    );
}

public flow expanded_stage(name: string, state: WorkLedger, wide: bool, high_input: bool) -> unit {
    progress("STAGE " + name);
    progress(expanded_ledger_text(state, wide, high_input));
}

public flow chain_stage(name: string, state: WorkLedger, user_context: bool) -> unit {
    progress("STAGE " + name);
    progress(historical_ledger_text(state) + if user_context {
        "; per-turn configured allowances are not measured usage; user-context work cannot continue or resume"
    } else {
        "; per-turn configured allowances are not measured usage; bounded v2 continuation requires a fresh durable claim and current confirmation"
    });
}

flow prepare_policy<P ~ WorkBudgetPolicy>(
    policy: P,
    input: WorkRequest,
    original_error: (string) -> string ![],
    chain_read: bool,
    inspect_plan: bool,
    inspect_all: bool,
    unicode: bool
) -> Result<Pending, Failure> {
    let parameters = policy.parameters();
    let expanded = parameters.expanded;
    let wide = parameters.wide;
    let high_input = parameters.high_input;
    var state = fresh();
    let maximum = policy.maximum();
    let selected = input.selected;
    let invalid = ledger_error(state);
    if invalid != "" {
        return failed(state, invalid);
    }
    let capacity = "one read/search up to " + from_i32(scan_i32()) + " bytes, three edit reads up to "
        + from_usize(file_bytes()) + " bytes each, and one atomic maximum";
    progress(if wide {
        "RESERVATION work" + from_i32(maximum.steps) + " steps/" + from_i32(maximum.calls) + " calls/"
            + from_i32(maximum.generation) + " generation/" + from_i32(maximum.native_tokens)
            + " configured native; edit tail6 steps/3 calls/" + if high_input {
            "393216 generation; "
        } else {
            "143360 generation; "
        } + capacity
    } else {
        if expanded {
            "RESERVATION work13 steps/7 calls/51200 generation/1335296 native; edit tail6 steps/3 calls/38912 generation/786432 native; "
                + capacity
        } else {
            "RESERVATION work13 steps/7 calls/47104 generation/196608 historical native allowance (not a provider cap); edit tail6 steps/3 calls/38912 generation/163840 historical allowance; one read/search and one atomic maximum"
        }
    });
    let read_result = if unicode {
        run_context_policy(
            UnicodeContext {
                require_tool = true,
                expanded,
                wide,
                high_input
            },
            input.request,
            input.allowed,
            state.read,
            "read-",
            true,
            false,
            false
        )
    } else {
        run_context_policy(
            AsciiContext {
                compatible = chain_read
            },
            input.request,
            input.allowed,
            state.read,
            "read-",
            true,
            inspect_plan,
            inspect_all
        )
    };
    let read = match read_result {
        Ok(value) => value,
        Err(failure) => {
            state = state {
                read = failure.state
            };
            if !failure.resolved {
                progress("RESERVATION read unresolved; no subsequent edit work");
            }
            return failed(state, failure.error);
        }
    };
    state = state {
        read = read.ledger
    };
    let pending = match collect(
        read.child,
        read.status,
        read.request,
        read.task,
        read.allowed,
        wide,
        high_input
    ) {
        Ok(value) => value,
        Err(error) => {
            return failed(state, error);
        }
    };
    let evidence = match finish_evidence(pending, read.answer) {
        Ok(value) => value,
        Err(error) => {
            return failed(state, error);
        }
    };
    if evidence.ledger.steps != read.ledger.steps || evidence.ledger.calls != read.ledger.calls
        || evidence.ledger.tokens != read.ledger.tokens || evidence.ledger.tools != read.ledger.tools
        || evidence.ledger.scan != read.ledger.scan {
        return failed(state, "read evidence ledger mismatch");
    }
    let before = match perform EditOriginal::read(selected.path) {
        Ok(value) => value,
        Err(error) => {
            return failed(state, error);
        }
    };
    let original = original_error(before);
    if original != "" {
        return failed(state, original);
    }
    let plan = Context {
        edit = context(EditStage::Plan, selected, input.request, "", before),
        evidence
    };
    let error = context_error(plan);
    if error != "" {
        return failed(state, error);
    }
    state = match policy.reserve_edit(state, true) {
        Ok(value) => value,
        Err(error) => {
            return failed(state, error);
        }
    };
    perform HarnessWorkStage::write("edit-plan", state);
    let plan_raw = perform LegacyEditStages::plan(plan);
    if inspect_all {
        diagnostic(response_text(plan_raw, "edit-plan", "lab-qwen-", 4096));
    }
    let decoded_plan = if chain_read {
        decode_work_plan(plan_raw)
    } else {
        decode_plan(plan_raw)
    };
    let task = match decoded_plan {
        Ok(value) => value,
        Err(error) => {
            return failed(state, error);
        }
    };
    state = match policy.reserve_edit(state, false) {
        Ok(value) => value,
        Err(error) => {
            return failed(state, error);
        }
    };
    display("EVENT main -> edit-child request ", task);
    let delegated = Context {
        edit = context(EditStage::Child, selected, input.request, task, before),
        evidence
    };
    let child_error = context_error(delegated);
    if child_error != "" {
        return failed(state, child_error);
    }
    state = match policy.reserve_edit(state, true) {
        Ok(value) => value,
        Err(error) => {
            return failed(state, error);
        }
    };
    perform HarnessWorkStage::write("edit-child", state);
    let edit_raw = perform LegacyEditStages::child(delegated);
    if inspect_all {
        diagnostic(response_text(edit_raw, "edit-child", "lab-qwen-", 32768));
    }
    let decoded_edit = if expanded && before == "" {
        decode_empty_edit(edit_raw)
    } else {
        if chain_read {
            decode_work_edit(edit_raw)
        } else {
            decode_edit(edit_raw)
        }
    };
    let request = match decoded_edit {
        Ok(value) => value,
        Err(error) => {
            return failed(state, error);
        }
    };
    let prepared = match (
        if expanded {
            prepare_original(selected.path, before, request.target, request.replacement)
        } else {
            prepare_original_legacy(selected.path, before, request.target, request.replacement)
        }
    ) {
        Ok(value) => value,
        Err(error) => {
            return failed(
                state,
                if chain_read {
                    response_error(edit_raw, "edit-child", "proposal", 32768)
                } else {
                    error
                }
            );
        }
    };
    state = match policy.reserve_edit(state, false) {
        Ok(value) => value,
        Err(error) => {
            return failed(state, error);
        }
    };
    return Ok(
        Pending {
            selected,
            prepared,
            evidence,
            request = input.request,
            task,
            state,
            high_input = parameters.high_input
        }
    );
}

flow prepare_mode(
    input: WorkRequest,
    original_error: (string) -> string ![],
    chain_read: bool,
    inspect_plan: bool,
    inspect_all: bool,
    unicode: bool,
    expanded: bool,
    wide: bool,
    high_input: bool
) -> Result<Pending, Failure> {
    if high_input {
        return prepare_policy<HighInputWorkBudget>(
            HighInputWorkBudget {},
            input,
            original_error,
            chain_read,
            inspect_plan,
            inspect_all,
            unicode
        );
    }
    if wide {
        return prepare_policy<LargeWorkBudget>(
            LargeWorkBudget {},
            input,
            original_error,
            chain_read,
            inspect_plan,
            inspect_all,
            unicode
        );
    }
    if expanded {
        return prepare_policy<ExpandedWorkBudget>(
            ExpandedWorkBudget {},
            input,
            original_error,
            chain_read,
            inspect_plan,
            inspect_all,
            unicode
        );
    }
    return prepare_policy<HistoricalWorkBudget>(
        HistoricalWorkBudget {},
        input,
        original_error,
        chain_read,
        inspect_plan,
        inspect_all,
        unicode
    );
}

public flow prepare_with(
    input: WorkRequest,
    original_error: (string) -> string ![],
    chain_read: bool,
    inspect_plan: bool,
    inspect_all: bool
) -> Result<Pending, Failure> {
    return prepare_mode(
        input,
        original_error,
        chain_read,
        inspect_plan,
        inspect_all,
        false,
        false,
        false,
        false
    );
}

public flow prepare_unicode(input: WorkRequest, original_error: (string) -> string ![]) -> Result<
    Pending,
    Failure
> {
    return prepare_mode(input, original_error, false, false, false, true, false, false, false);
}

public flow prepare_expanded_unicode(
    input: WorkRequest,
    original_error: (string) -> string ![],
    wide: bool,
    high_input: bool
) -> Result<Pending, Failure> {
    return prepare_mode(input, original_error, false, false, false, true, true, wide, high_input);
}

public flow prepare_chain(
    input: WorkRequest,
    original_error: (string) -> string ![],
    inspect_plan: bool,
    inspect_all: bool
) -> Result<Pending, Failure> {
    return prepare_mode(input, original_error, true, inspect_plan, inspect_all, false, false, false, false);
}

public flow complete(pending: Pending, outcome: Confirmed) -> Result<Completed, Failure> {
    let state = match bump_edit_mode(pending.state, false, pending.high_input) {
        Ok(value) => value,
        Err(error) => {
            return Err(Failure {
                state = pending.state,
                error = "edit completed; " + error
            });
        }
    };
    let final = Context {
        edit = completed_context(pending.request, pending.task, pending.prepared.proposal.before, outcome),
        evidence = pending.evidence
    };
    let error = context_error(final);
    if error != "" {
        return Err(Failure {
            state,
            error = "edit completed; " + error
        });
    }
    return Ok(Completed {
        context = final,
        state,
        high_input = pending.high_input
    });
}

flow finish_mode(completed: Completed, work: bool, inspect_all: bool, history: bool) -> Result<
    Summary,
    Failure
> {
    let state = match bump_edit_mode(completed.state, true, completed.high_input) {
        Ok(value) => value,
        Err(error) => {
            return Err(Failure {
                state = completed.state,
                error = "edit completed; " + error
            });
        }
    };
    perform HarnessWorkStage::write("edit-aggregate", state);
    let answer = perform LegacyEditStages::aggregate(completed.context);
    if inspect_all {
        diagnostic(response_text(answer, "edit-aggregate", "lab-qwen-", 512));
    }
    let error = if history {
        history_summary_error(answer, "final answer")
    } else {
        if work {
            work_summary_error(answer)
        } else {
            text_error(answer, "final answer")
        }
    };
    if history && error == "final answer requires 1..1048576 nonblank UTF-8 bytes" {
        progress("MODEL SUMMARY unavailable: blank or over limit; the edit was already confirmed. A factual fallback will be recorded.");
        return Ok(Summary {
            answer = history_fallback_summary(),
            state,
            model_generated = false
        });
    }
    if error != "" {
        return Err(Failure {
            state,
            error = "edit completed; " + error
        });
    }
    return Ok(Summary {
        answer,
        state,
        model_generated = true
    });
}

public flow finish_summary(completed: Completed, work: bool, inspect_all: bool) -> Result<Summary, Failure> {
    return finish_mode(completed, work, inspect_all, false);
}

public flow finish_history_summary(completed: Completed) -> Result<Summary, Failure> {
    return finish_mode(completed, false, false, true);
}

public flow prepare<S ~ WorkModelStages>(stages: S, input: WorkRequest, wide: bool, high_input: bool) -> Result<
    Pending,
    Failure
> {
    let original: (string) -> string ![] = (value: string) => "";
    return prepare_expanded_unicode(input, original, wide, high_input) with {
        HarnessWorkStage::write(name, state) => expanded_stage(name, state, wide, high_input);
        LegacyStringStages::main(value) => stages.read(value);
        LegacyStringStages::child(task, files, selected) => stages.read_child(task, files, selected);
        LegacyEditStages::plan(value) => stages.plan(value);
        LegacyEditStages::child(value) => stages.propose(value);
        LegacyEditStages::aggregate(value) => stages.summarize(value);
    };
}

public flow summarize<S ~ WorkModelStages>(stages: S, completed: Completed, wide: bool, high_input: bool) -> Result<
    Summary,
    Failure
> {
    return finish_history_summary(completed) with {
        HarnessWorkStage::write(name, state) => expanded_stage(name, state, wide, high_input);
        LegacyEditStages::aggregate(value) => stages.summarize(value);
    };
}

public flow prepare_legacy<S ~ WorkModelStages>(stages: S, input: WorkRequest) -> Result<Pending, Failure> {
    let original: (string) -> string ![] = (value: string) => "";
    return prepare_unicode(input, original) with {
        HarnessWorkStage::write(name, state) => historical_stage(name, state);
        LegacyStringStages::main(value) => stages.read(value);
        LegacyStringStages::child(task, files, selected) => stages.read_child(task, files, selected);
        LegacyEditStages::plan(value) => stages.plan(value);
        LegacyEditStages::child(value) => stages.propose(value);
        LegacyEditStages::aggregate(value) => stages.summarize(value);
    };
}

public flow summarize_legacy<S ~ WorkModelStages>(stages: S, value: Completed) -> Result<Summary, Failure> {
    return finish_history_summary(value) with {
        HarnessWorkStage::write(name, state) => historical_stage(name, state);
        LegacyEditStages::aggregate(item) => stages.summarize(item);
    };
}
