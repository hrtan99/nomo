Thank you for the official 0.30.1 update. Both original #113 and #114 repro packages now compile (exit 0) on the unmodified release SDK. The full downstream TUI still has remaining checked-origin diagnostics.

The original 39-line #114 case compiles on 0.30.1. Calling the scene cache through SceneSource still produces `match payload requires checked latent callable origins` and `existential method receiver is missing checked packing evidence` in display. This case adds the behavioral boundary used by PresentationJobs.lookup, without Tasks or Handlers.

Here is the reduced positive case (34 lines); expected behavior is successful checked compilation. Observed exit status is 1.

`etas.toml`:

```toml
[package]
name="surface_spec_return"
version="0.1.0"
edition="2026"
[source]
root="src"
[[bin]]
name="surface-spec-return"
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
type Scene = { frame: Frame };
type SavedScene = { key: string, scene: Scene };
agent Scenes = { saved: Array<SavedScene> };
impl Scenes {
    flow publish(var self, key: string, scene: Scene) -> unit {
        self.saved = self.saved.retain(item => item.key != key).push(SavedScene { key, scene });
    }
}
spec SceneSource { flow lookup(self, key: string) -> Option<Scene> ![]; }
impl Scenes ~ SceneSource { flow lookup(self, key: string) -> Option<Scene> { return self.saved.iter().find(item => item.key == key).map(item => item.scene); } }
flow display<S ~ SceneSource>(source: S, key: string) -> string {
    return match source.lookup(key) { Some(scene) => scene.frame.text(0), None() => "" };
}
flow main(args: Array<string>) -> i32 {
    let frame = Frame { body = Some(Viewport { source = NativeRows { rows = ["synthetic"] } }) };
    let scenes = Scenes { saved = [] };
    scenes.publish("one", Scene { frame });
    if display(scenes, "one") != "synthetic" { abort("forwarded surface failed"); }
    return 0;
}
```

The actual diagnostics from this case are:

```text
error[effect::IncompleteEffectFacts]: match payload requires checked latent callable origins
 --> /proof/surface-forwarding/src/app/main.es:26:12
  |     return match source.lookup(key) { Some(scene) => scene.frame.text(0), None() => "" };
  |            ^ match payload requires checked latent callable origins
error[effect::IncompleteEffectFacts]: call effect selector specialization failed: invalid callable environment: existential method receiver is missing checked packing evidence
 --> /proof/surface-forwarding/src/app/main.es:26:54
  |     return match source.lookup(key) { Some(scene) => scene.frame.text(0), None() => "" };
  |                                                      ^ call effect selector specialization failed: invalid callable environment: existential method receiver is missing checked packing evidence
error[effect::IncompleteEffectFacts]: match payload requires checked latent callable origins
 --> /proof/surface-forwarding/src/app/main.es:26:12
  |     return match source.lookup(key) { Some(scene) => scene.frame.text(0), None() => "" };
  |            ^ match payload requires checked latent callable origins
error[effect::EscapedEffect]: frontend rejected this effect behavior: UnresolvedEffect
 --> /proof/surface-forwarding/src/app/main.es:28:1
  | flow main(args: Array<string>) -> i32 {
  | ^ frontend rejected this effect behavior: UnresolvedEffect
warning[effect::RuntimeRequiredInPhase1]: checked HIR execution requires interpreter orchestration: host={}, features={TaskScheduler}
 --> /proof/surface-forwarding/src/app/main.es:19:5
  |     flow publish(var self, key: string, scene: Scene) -> unit {
  |     ^ checked HIR execution requires interpreter orchestration: host={}, features={TaskScheduler}
error[effect::EscapedEffect]: frontend rejected this effect behavior: UnresolvedEffect
 --> /proof/surface-forwarding/src/app/main.es:25:1
  | flow display<S ~ SceneSource>(source: S, key: string) -> string {
  | ^ frontend rejected this effect behavior: UnresolvedEffect
```

Official graph: CLI `2dce10fbc517a4cf85301b31b7474b94b2100015`, frontend `9b6fa4be8cd9f93657d6efc2c7003fe48e40d5e1`, core `199c784647c1ee5ceca1fae7f454ecef604dbe85`, interpreter `53ae643931c063c851098d0afbe26af8145e3aee`; std 0.14.0, Linux/aarch64, release with eight build jobs. No source override or SDK patch. The checked SDK binary SHA-256 is `54f581a47958dacd68912876c01eca4d997dd7fb3c497705ac5c947f542331f4`. The package has no Nomo import, private data, credentials, model or filesystem/command operation.
