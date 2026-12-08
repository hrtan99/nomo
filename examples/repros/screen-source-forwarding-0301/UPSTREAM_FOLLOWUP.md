One more independent remaining #114 boundary has now been reduced from the actual selection component. It is a pure 42-line program with no Tasks, Handlers or Nomo imports. This removes the generic scene service: Screen forwards a base Frame carrying the Rows existential while its two overlay Frames have no viewport. The layer-only update should preserve the base source, but the checked evidence is lost at `range.overlay(screen.snapshot())`.

Expected: compile successfully. Observed on the same official 0.30.1 graph reported above: exit 1 before execution.

`etas.toml`:

```toml
[package]
name="screen_source_forwarding"
version="0.1.0"
edition="2026"
[source]
root="src"
[[bin]]
name="screen-source-forwarding"
module="app.main"
flow="main"
```

`src/app/main.es`:

```etas
module app.main;
spec Rows { flow text(self, index: usize) -> string ![]; }
type NativeRows = {};
impl NativeRows ~ Rows { flow text(self, index: usize) -> string { return "synthetic"; } }
type Viewport = { source: ? ~ Rows };
type Frame = { body: Option<Viewport>, layers: Array<usize> };
impl Frame {
    flow empty() -> Frame { return Frame { body = None(), layers = [] }; }
    flow text(self, index: usize) -> string {
        let view = match self.body { Some(value) => value, None() => { return ""; } };
        return view.source.text(index);
    }
    flow with_layers(self, overlay: Frame, status: Frame) -> Frame {
        return self { layers = self.layers.extend(overlay.layers).extend(status.layers) };
    }
}
type Screen = { base: Frame, editor: Frame, status: Frame };
impl Screen {
    flow new(base: Frame) -> Screen { return Screen { base, editor = Frame.empty(), status = Frame.empty() }; }
    flow snapshot(self) -> Frame { return self.base.with_layers(self.editor, self.status); }
}
type Range = { indices: Array<usize> };
impl Range {
    flow overlay(self, frame: Frame) -> string {
        var text = "";
        for index in self.indices { text = text + frame.text(index); }
        return text;
    }
}
type Selection = { retained: Option<Range> };
impl Selection {
    flow present(self, screen: Screen) -> string {
        return match self.retained { Some(range) => range.overlay(screen.snapshot()), None() => "" };
    }
}
flow main(args: Array<string>) -> i32 {
    let base = Frame { body = Some(Viewport { source = NativeRows {} }), layers = [] };
    let screen = Screen.new(base);
    let selection = Selection { retained = Some(Range { indices = [0] }) };
    if selection.present(screen) != "synthetic" { abort("screen source forwarding failed"); }
    return 0;
}
```

Exact diagnostics:

```text
error[effect::IncompleteEffectFacts]: call effect selector specialization failed: invalid callable environment: existential method receiver is missing checked packing evidence
 --> /proof/screen-forwarding/src/app/main.es:33:53
  |         return match self.retained { Some(range) => range.overlay(screen.snapshot()), None() => "" };
  |                                                     ^ call effect selector specialization failed: invalid callable environment: existential method receiver is missing checked packing evidence
error[effect::EscapedEffect]: frontend rejected this effect behavior: UnresolvedEffect
 --> /proof/screen-forwarding/src/app/main.es:36:1
  | flow main(args: Array<string>) -> i32 {
  | ^ frontend rejected this effect behavior: UnresolvedEffect
error[effect::EscapedEffect]: frontend rejected this effect behavior: UnresolvedEffect
 --> /proof/screen-forwarding/src/app/main.es:32:5
  |     flow present(self, screen: Screen) -> string {
  |     ^ frontend rejected this effect behavior: UnresolvedEffect
```

This is independent of the scene-service return case. The full TUI currently reports corresponding selection, graph-return and Task/race diagnostic-capture errors. The original #113/#114 repros both compile on 0.30.1, and the actual channel/answer/terminal-ack transport regression runs successfully on that SDK with no timer/Host operations other than test output. Full TUI runtime acceptance has not been reached.
