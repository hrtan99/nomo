On the official Etas 0.30.0 release SDK, this standalone synthetic 39-line program fails to retain existential receiver facts through nested ordinary values and an agent-owned array. There is **no Task or Handler** in the package; this independently distinguishes the boundary from #113. No Nomo import, filesystem/command operation, model, credential or private data is involved.

Expected: compile the pure `Rows` implementation carried through `Viewport` → `Frame.body: Option<Viewport>` → `Pointer.frame: Option<Frame>` and a scene cache. The entry supplies every receiver as `NativeRows` and checks the resulting synthetic string.

Observed: compile exits 1 before execution. Primary diagnostics:

```text
main.es:17:54 — self.frame.unwrap().text(index)
IncompleteEffectFacts: existential method receiver is missing checked packing evidence

main.es:24:16 — self.saved.iter().find(...).map(...)
main.es:27:22 — self.saved.retain(...).push(...)
IncompleteEffectFacts: spec invocation callback has no checked value sources
```

Reproduce:

```sh
etas --no-config --cache off compile . --flow main -o /tmp/surface-packing.artifact
```

`etas.toml`:

```toml
[package]
name="surface_packing"
version="0.1.0"
edition="2026"
[source]
root="src"
[[bin]]
name="surface-packing"
module="app.main"
flow="main"
```

`src/app/main.es`:

```etas
module app.main;
spec Rows { flow text(self, index: usize) -> string ![]; }
type NativeRows = { rows: Array<string> };
impl NativeRows ~ Rows {
    flow text(self, index: usize) -> string { return self.rows.get(index).unwrap_or(""); }
}
type Viewport = { source: ? ~ Rows };
type Frame = { body: Option<Viewport> };
impl Frame {
    flow text(self, index: usize) -> string {
        let view = match self.body { Some(value) => value, None() => { return ""; } };
        return view.source.text(index);
    }
}
type Pointer = { frame: Option<Frame> };
impl Pointer {
    flow text(self, index: usize) -> string { return self.frame.unwrap().text(index); }
}
type Scene = { frame: Frame };
type SavedScene = { key: string, scene: Scene };
agent Scenes = { saved: Array<SavedScene> };
impl Scenes {
    flow lookup(self, key: string) -> Option<Scene> {
        return self.saved.iter().find(item => item.key == key).map(item => item.scene);
    }
    flow publish(var self, key: string, scene: Scene) -> unit {
        self.saved = self.saved.retain(item => item.key != key).push(SavedScene { key, scene });
    }
}
flow main(args: Array<string>) -> i32 {
    let frame = Frame { body = Some(Viewport { source = NativeRows { rows = ["synthetic"] } }) };
    let pointer = Pointer { frame = Some(frame) };
    let scenes = Scenes { saved = [] };
    scenes.publish("one", Scene { frame });
    if pointer.text(0) != "synthetic" || scenes.lookup("one").unwrap().frame.text(0) != "synthetic" {
        abort("surface routing failed");
    }
    return 0;
}
```

Official unmodified release graph (Linux/aarch64):
- CLI `db2217be8416b93f4b260ac05548bd39bbbf68ca`
- Core `199c784647c1ee5ceca1fae7f454ecef604dbe85`
- Frontend `3088b4b6e776c90b1d7798504124a2f0d359537a`
- Interpreter `50c0626982d44094f8169bc8d03a1d3bde8a9cd7`
- Std 0.14.0, installed release SDK, no source override/patch.

Downstream needs a neutral canvas surface supplied by a pure interface, stored as part of selection/scene values. The full downstream compilation produces these same diagnostics, independently of its Task/Handler generic-record diagnostic in #113. A shared compiler root cause has not been established.
