# Nomo GUI — Nocturne

This is an independent **Etas** package. `state.es` owns presentation values and
event updates; `view.es` computes layout, cards, directed links and animation
frames; `main.es` assembles the synthetic preview. It imports no Nomo runtime
implementation and has no model, filesystem, process, storage or approval power.
The existing Nomo CLI entry is unchanged.

![Preview rendered from actual Etas output](preview.gif)

The GIF plays 64 frames exported by Etas at an illustrative 80 ms interval.
It demonstrates the renderer, **not working native timer playback**. The data is
explicitly synthetic. No real multi-agent scheduler or live conversation feed is
connected to this package.

## Visual language

Nocturne uses a charcoal canvas, warm ivory type, copper focus and jade completion
marks. The header pairs a small geometric monogram with a widely spaced wordmark.
Subtle rules and generous spacing establish hierarchy without enclosing every
section in a border. The dim dot field gives the topology a spatial reference.

The left column is a compact mission index: purpose, ensemble and recent signals.
The larger right canvas is the working graph. Agents follow dependency columns;
branches share a junction and converge into directional links. The selected
agent receives a warm surface and a matching index highlight. Details and output
sit below the graph in a quiet two-column reading area. A narrow viewport shifts
to retain the selected agent, counting other nodes outside the visible area.

Motion has two meanings: a short copper light tail travels **toward a working
agent**, and its status dot breathes slowly. The trails have independent phases
and a pause between passes. Complete and waiting nodes remain still. There are
no animated context gauges, fabricated throughput charts or flashing text.
Context bars show the supplied percentage; animation never changes that value.
The static entry is also the motion-free preview.

## Run

From the repository root, with the already-installed official Etas 0.25.0 SDK
and Nomo Docker image:

```sh
./gui/run --demo
./gui/run --demo --agent review --columns 132 --rows 48
./gui/run --help
```

Enlarge the terminal to at least 132 columns × 48 rows for the default preview.
`--columns` and `--rows` set a different viewport, with a minimum of 100 × 44.
This is a static frame that returns to the shell; the selected agent is chosen
by `--agent`, not by live keyboard navigation. The preview shows a left-hand
agent/activity panel and right-hand topology, selected-agent details and output.
Additional nodes outside the graph viewport are counted rather than discarded.

With an Etas binary installed directly on the machine, no launcher is needed:

```sh
etas --no-config --cache off run ./gui --flow main --profile preview --allow-effects --args --demo
```

Export actual animation frames without a timer (ANSI frames separated by U+000C):

```sh
./gui/run --demo --export-frames --frames 64 > /tmp/nomo-gui.frames
```

The native timed entry is retained for the Host fix:

```sh
./gui/run --animate --demo --frames 120
```

On the tested SDK it exits **before executing** with `MissingHostHandler: missing
Phase 1 host service for Time`. This is not a passing command yet. Normal exit
restores the alternate screen; the launcher also resets terminal display modes
on exit. Native managed terminal cleanup still requires the API below.

## Connect application events

`Dashboard` contains supplied agents, directed links and timestamped activity.
The `Status` enum distinguishes waiting, working, complete, blocked and failed.
`Event.AgentChanged`, `LinksChanged` and `ActivityAdded` update those values using
`update`. The application owns the facts, timestamps and context percentages.
`None` means there is no context measurement; the view does not fabricate one.

Call `compose(state, size, selected_id)` after a state, selection or size change.
Output `scene.background` once, then `animate(scene, tick)` on each tick. Animation
only changes link particles and working indicators. It neither advances tasks
nor invents progress. Each tick restores the previous three-cell trails before
painting the new light tails, including shared junctions, and updates the
breathing indicators without clearing the screen or recomputing layout. **Only
explicit links** imply dependencies. Cyclic/unresolved nodes share an unranked
lane; the layout does not turn their links into scheduling authority.
Recomposition currently paints the entire background; diffing changed dashboards
is not implemented. Call animation ticks sequentially after drawing a background.

Until terminal-cell width exists in std, field clipping uses a conservative
two-column allowance for non-ASCII scalars. This can truncate combining/emoji
sequences early and is not an exact Unicode display-width implementation. No
handwritten Unicode width table is introduced.

## Remaining Host / standard-library work

See [the exact upstream API request](UPSTREAM_TERMINAL_API.md). Single-key input,
live resize, paste, focus and mouse handling are not implemented by this preview.
The current CLI's `Clock` readiness also blocks native timed playback. The
renderer and its frame sequence run independently of all of these interfaces.

No credentials are read, no models are called and no application work is sent to
agents. `gui/run` is a shell transport to the installed SDK; all presentation
behavior is Etas. The Python image rendering used to illustrate the exported
frames is development tooling, not a GUI runtime dependency.
