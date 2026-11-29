## std 0.12 TextBuilder.build loses the runtime's efficient string-concatenation path

On official CLI 0.26.0, assembling **256 identical Unicode fragments / 15,616 output bytes** takes about **2,019.50 ms** with `TextBuilder.append/build`, versus **1.28 ms** with `text = text + part`. The outputs are byte-identical (SHA-256 `df72f91516f79d851d4819f1846c45953c52580dd165d44137eaef59bb12368e`). These are single positive measurements of the `interpreter.eval` span, excluding compilation and SDK loading, not a general throughput claim.

This surfaced in a terminal consumer: each agent selection took 3.88–3.91 s. Instrumenting one synthetic frame attributed about 2.81 s to the final `TextBuilder.build()`, about 0.72 s to layout/drawing, and under 1 ms to console output. The consumer also unnecessarily rebuilt unchanged topology. Switching only frame assembly to `+` preserved the exact ANSI output; reusing layout reduced actual-launcher selection latency to 74–87 ms.

### Minimal positive reproduction

```etas
module app.main;
import std.io.{IOError, print};
import std.text.TextBuilder;

flow part() -> string {
    return "Nomo terminal frame / selected agent / Unicode: 鹈鹕 café\n";
}
public flow builder(args: Array<string>) -> i32 ![Console, Error<IOError>] {
    var text = TextBuilder.new();
    var index: usize = 0;
    while index < 256 {
        text.append(part());
        index = index + 1;
    }
    print(text.build());
    return 0;
}
public flow concat(args: Array<string>) -> i32 ![Console, Error<IOError>] {
    var text = "";
    var index: usize = 0;
    while index < 256 {
        text = text + part();
        index = index + 1;
    }
    print(text);
    return 0;
}
```

Use a package declaring both entry flows, with builtin std >=0.12, and a local profile allowing Console. For each flow:

```sh
etas --no-config --cache off run . --flow builder --profile local --allow-effects --profile-out builder.json > builder.txt
etas --no-config --cache off run . --flow concat --profile local --allow-effects --profile-out concat.json > concat.txt
cmp builder.txt concat.txt
```

### API assessment / suggested ownership

The `append` → `build` interface can stay unchanged. The current implementation in `crates/etas_std/library/std/text/builder.es` reverses its chunks, iterates `chars(chunk)`, pushes every scalar into an `Array<char>`, then reconstructs a string. Existing valid text fragments unnecessarily pass through language-level scalar decoding and reconstruction. `std.text.concat/join` delegate to this builder; that shared implementation path was inspected, not separately benchmarked here.

The runtime already supports efficient segmented/owned string concatenation for `+` (see interpreter `testing/execution_performance/segmented_concat.rs`). Please route bulk assembly through the existing string-concatenation machinery, or give the existing build operation an equivalent optimized implementation. This is primarily a **standard-library implementation and performance-contract gap**, rather than a need for a new Terminal/Host API. A documented bulk-build cost model and an allocation/work-count regression check would make the intended API choice clearer. No new terminal API, Unicode implementation in the consumer, or negative-test matrix is proposed.

### Exact tested environment

- CLI: `cc995789effe6032ebb606d070f50cd911b04027` (0.26.0)
- Core/std: `2fafc69297be052ea88543d760d9fab04e25fec7` (std 0.12.0)
- Frontend: `c4294b900698970cc40d4e698dafdad82d52803a`
- Interpreter: `168c9dc7bfec655f358f5b860b231d6d6d9100a6`
- CLI binary SHA-256: `1d8756d28d25ebc5577a58ab0d0ed4ee7669a7291e67ccc88e1aff68ea33be9c`
- Official release build, matching installed std artifact, no source overrides.
- Linux/aarch64 Docker, 4 CPUs / 4 GiB / 256 PIDs, no network, no models or credentials.
- Reproducer package and profile results are retained in Nomo's `examples/repros/text-builder-0260`.
