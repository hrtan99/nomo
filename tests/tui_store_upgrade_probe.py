"""Verify the real typed TUI upgrade across fresh official Etas processes."""
from pathlib import Path
import argparse
import json
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / 'migrations/tui-store'
CHECKS = r'''
flow seed(args: Array<string>) -> i32 {
    Drafts.Drafts.put("native-test", Draft { left = "left-鹈鹕", right = "-right" });
    Routes.Routes.put("old-host", ModelTransfer {
        session = "native-test", service = "demo", model = "demo-model",
        pane = nomo.adapters.tui.workspace.Pane::Graph, scroll = 17,
        queues = [nomo.adapters.tui.controller.ScheduledQueue {
            session = "native-test", model = "demo-model", messages = ["one", "two"]
        }]
    });
    Sends.Sends.put("old-send", ModelSubmission {
        session = "native-test", service = "demo", model = "demo-model", text = "explicit send"
    });
    target.Outbox.Messages.put("native-test", ["one", "two", "held"]);
    target.Preferences.Models.put("native-test\ndemo", "demo-model");
    return 0;
}

flow verify(args: Array<string>) -> i32 {
    if target.Data.Drafts.get("native-test") != Some(current.Draft { left = "left-鹈鹕", right = "-right" }) {
        abort("draft/caret changed");
    }
    if Drafts.Drafts.get("native-test") != Some(Draft { left = "left-鹈鹕", right = "-right" }) {
        abort("original draft removed");
    }
    let route = (target.NativeWorkbench {}).claim("old-host", "native-test", "demo-model", "demo").unwrap();
    if route.pane != current.Pane::Graph || route.scroll != 17 || route.queues.get(0).unwrap().messages != ["one", "two"] {
        abort("handoff changed");
    }
    if (target.NativeWorkbench {}).claim("old-host", "native-test", "demo-model", "demo") != None() {
        abort("consumed handoff replayed");
    }
    if target.Outbox.Messages.get("native-test") != Some(["one", "two", "held"]) {
        abort("held queue changed");
    }
    if (target.NativeWorkbench {}).model("native-test", "demo") != Some("demo-model") {
        abort("preference changed");
    }
    if target.Submissions.Sends.get("old-send").unwrap().text != "explicit send" {
        abort("submission changed");
    }
    return 0;
}
'''


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--cli', required=True, type=Path)
    parser.add_argument('--evidence-dir', required=True, type=Path)
    args = parser.parse_args()
    evidence = Path(tempfile.mkdtemp(prefix='nomo-tui-store-', dir=args.evidence_dir)).resolve()
    package = evidence / 'package'
    shutil.copytree(ROOT / 'src', package / 'src')
    for source, destination in {
        'controller.es': 'nomo/adapters/tui/controller.es',
        'workspace.es': 'nomo/adapters/tui/workspace.es',
        'reader.es': 'nomo/adapters/storage/tui.es',
    }.items():
        shutil.copy(MIGRATION / source, package / 'src' / destination)
    # Seed and check beside the historical schemas, without exporting them.
    reader = package / 'src/nomo/adapters/storage/tui.es'
    reader.write_text(reader.read_text() + CHECKS)
    manifest = (MIGRATION / 'etas.toml').read_text()
    for flow in ['seed', 'verify']:
        manifest += f'\n[[bin]]\nname = "tui-store-{flow}"\nmodule = "nomo.adapters.storage.tui"\nflow = "{flow}"\n'
    (package / 'etas.toml').write_text(manifest)
    steps = [
        ('seed', [str(args.cli), '--no-config', 'run', str(package), '--flow', 'seed', '--profile', 'upgrade', '--allow-effects']),
        ('upgrade', ['python3', str(MIGRATION / 'upgrade.py')]),
        ('verify', [str(args.cli), '--no-config', 'run', str(package), '--flow', 'verify', '--profile', 'upgrade', '--allow-effects']),
    ]
    print('EVIDENCE ' + str(evidence), flush=True)
    for name, command in steps:
        result = subprocess.run(command, capture_output=True, text=True, timeout=90)
        (evidence / (name + '.log')).write_text(result.stdout + result.stderr)
        assert result.returncode == 0, name + '\n' + result.stdout + result.stderr
    report = {'sdk': subprocess.check_output([str(args.cli), '--version'], text=True).strip(),
              'processes': ['seed', 'actual typed upgrade', 'verify'],
              'draft_caret': True, 'queue_order_and_held_suffix': True, 'preference': True,
              'pane_scroll': True, 'submission': True, 'consumed_handoff_not_replayed': True,
              'original_record_retained': True}
    (evidence / 'result.json').write_text(json.dumps(report, indent=2) + '\n')
    print('PASS typed TUI upgrade preserves state across processes', flush=True)


if __name__ == '__main__':
    main()
