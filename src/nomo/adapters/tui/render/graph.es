module nomo.adapters.tui.render.graph;

import nomo.adapters.tui.core.ports.Dashboard;
import nomo.adapters.tui.core.ports.Desk;
import nomo.adapters.tui.render.canvas.Frame;
import std.collections.Map;
import nomo.adapters.tui.core.ports.Node;
import nomo.adapters.tui.core.ports.NodeKind;
import nomo.adapters.tui.render.canvas.Painter;
import nomo.adapters.tui.render.theme.Palette;
import nomo.adapters.tui.core.ports.Pane;
import nomo.adapters.tui.core.ports.Picker;
import nomo.adapters.tui.render.canvas.Point;
import nomo.adapters.tui.render.canvas.Size;
import nomo.adapters.tui.core.ports.Status;
import nomo.adapters.tui.render.canvas.Surface;
import std.text.TextBuilder;
import nomo.adapters.tui.render.canvas.clipped;
import std.text.display_width;
import nomo.adapters.tui.render.canvas.escape;
import nomo.adapters.tui.render.canvas.fill_text;
import nomo.adapters.tui.render.canvas.fitted;
import nomo.adapters.tui.render.canvas.footer;
import std.text.from_usize;
import nomo.adapters.tui.core.session.is_working;
import nomo.adapters.tui.render.canvas.key;
import nomo.adapters.tui.render.canvas.rail_width;
import nomo.adapters.tui.core.session.status_text;

public type Card = {
    value: Node,
    at: Point,
    width: usize,
    ordinal: usize
};

public type Layer = {
    id: string,
    column: usize
};

public type Cell = {
    at: Point,
    glyph: string
};

public type Wire = {
    at: Point,
    left: bool,
    right: bool,
    up: bool,
    down: bool,
    tip: bool
};

public type Trail = {
    cells: Array<Cell>,
    phase: usize
};

public type Pulse = {
    at: Point,
    surface: string,
    phase: usize
};

// Keep the text and style at their painted coordinates so hit testing and
// selection can use the same layout that was written to the terminal.

public type Scene = {
    shell: Frame,
    background: Frame,
    palette: Palette,
    trails: Array<Trail>,
    pulses: Array<Pulse>,
    canvas: Frame,
    visible: Array<Card>,
    selected: string,
};

public flow layers(state: Dashboard) -> Array<Layer> {
    var placed: Array<Layer> = [];
    var remaining = state.nodes;
    while !remaining.is_empty() {
        let ready = remaining.retain(
            item => state.links.retain(link => link.target == item.id)
                .iter().all(link => placed.iter().any(parent => parent.id == link.source))
        );
        if ready.is_empty() {
            return placed.extend(remaining.iter().map(item => Layer {
                id = item.id,
                column = 0
            }).collect());
        }
        for item in ready {
            let parents = state.links.retain(link => link.target == item.id);
            let column = parents.iter().map(
                link => placed.iter().find(parent => parent.id == link.source)
                    .unwrap().column + 1
            ).max().unwrap_or(0);
            placed = placed.push(Layer {
                id = item.id,
                column
            });
        }
        remaining = remaining.retain(item => !placed.iter().any(layer => layer.id == item.id));
    }
    return placed;
}

public flow cards(state: Dashboard, size: Size, selected: string) -> Array<Card> {
    let positions = layers(state);
    let columns = positions.iter().map(item => item.column).max().unwrap_or(0) + 1;
    let available = size.columns - 33;
    let capacity = (available + 8) / 24;
    let shown = if columns < capacity {
        columns
    } else {
        capacity
    };
    let focused_column = match positions.iter().find(item => item.id == selected) {
        Some(item) => item.column,
        None() => 0,
    };
    let first_column = if focused_column >= shown {
        focused_column + 1 - shown
    } else {
        0
    };
    let lane_width = (available - (shown - 1) * 8) / shown;
    let width = if lane_width > 34 { 34 } else { lane_width };
    let height = size.rows - 16;
    let vertical_capacity = height / 7;
    var placed: Array<Card> = [];
    for (index, item) in state.nodes.iter().enumerate() {
        let column = positions.iter().find(layer => layer.id == item.id).unwrap().column;
        if column < first_column || column >= first_column + shown {
            continue;
        }
        let lane = positions.retain(layer => layer.column == column);
        let ordinal = lane.iter().position(layer => layer.id == item.id).unwrap();
        let focused_row = lane.iter().position(layer => layer.id == selected).unwrap_or(0);
        let first_row = if focused_row >= vertical_capacity {
            focused_row + 1 - vertical_capacity
        } else {
            0
        };
        if ordinal < first_row || ordinal >= first_row + vertical_capacity {
            continue;
        }
        let count = if lane.len() < vertical_capacity {
            lane.len()
        } else {
            vertical_capacity
        };
        placed = placed.push(
            Card {
                value = item,
                at = Point {
                    x = 32 + (column - first_column) * (lane_width + 8) + (lane_width - width) / 2,
                    y = 6 + height * (
                        (ordinal - first_row) * 2
                            + 1
                    ) / (count * 2) - 3
                },
                width,
                ordinal = index + 1,
            }
        );
    }
    return placed;
}

public flow segment(points: Array<Point>, end: Point) -> Array<Point> {
    var result = points;
    var at = result.iter().last().unwrap();
    while at.x != end.x {
        at = at {
            x = if at.x < end.x {
                at.x + 1
            } else {
                at.x - 1
            }
        };
        result = result.push(at);
    }
    while at.y != end.y {
        at = at {
            y = if at.y < end.y {
                at.y + 1
            } else {
                at.y - 1
            }
        };
        result = result.push(at);
    }
    return result;
}

public flow route(source: Card, target: Card) -> Array<Point> {
    let end = Point {
        x = target.at.x - 1,
        y = target.at.y + 2
    };
    let start = Point {
        x = source.at.x + source.width,
        y = source.at.y + 2
    };
    if end.x > start.x {
        let middle = (start.x + end.x) / 2;
        let points = segment([start], Point {
            x = middle,
            y = start.y
        });
        return segment(segment(points, Point {
            x = middle,
            y = end.y
        }), end);
    }
    // Back links travel around the cards, not through their labels.
    let begin = Point {
        x = source.at.x - 1,
        y = start.y
    };
    let top = if source.at.y < target.at.y {
        source.at.y - 2
    } else {
        target.at.y - 2
    };
    let points = segment([begin], Point {
        x = begin.x - 1,
        y = top
    });
    let across = segment(points, Point {
        x = end.x - 1,
        y = top
    });
    return segment(segment(across, Point {
        x = end.x - 1,
        y = end.y
    }), end);
}

public flow connect(wire: Wire, neighbor: Option<Point>) -> Wire {
    return match neighbor {
        Some(at) => wire {
            left = wire.left || at.x < wire.at.x,
            right = wire.right || at.x > wire.at.x,
            up = wire.up || at.y < wire.at.y,
            down = wire.down || at.y > wire.at.y,
        },
        None() => wire,
    };
}

public flow wire_glyph(wire: Wire) -> string {
    if wire.tip {
        return "›";
    }
    return match (wire.left, wire.right, wire.up, wire.down) {
        (true, true, true, true) => "┼",
        (true, true, true, false) => "┴",
        (true, true, false, true) => "┬",
        (true, false, true, true) => "┤",
        (false, true, true, true) => "├",
        (true, false, true, false) => "╯",
        (true, false, false, true) => "╮",
        (false, true, true, false) => "╰",
        (false, true, false, true) => "╭",
        _ => if wire.up || wire.down {
            "│"
        } else {
            "─"
        },
    };
}

public flow add_route(grid: Map<string, Wire>, points: Array<Point>) -> Map<string, Wire> {
    var result = grid;
    for (index, at) in points.iter().enumerate() {
        let wire = result.get(key(at)).unwrap_or(
            Wire {
                at,
                left = false,
                right = false,
                up = false,
                down = false,
                tip = false,
            }
        );
        let previous = if index == 0 {
            None()
        } else {
            points.get(index - 1)
        };
        let connected = connect(connect(wire, previous), points.get(index + 1));
        result = result.insert(key(at), connected {
            tip = connected.tip || index + 1 == points.len()
        });
    }
    return result;
}

// Both workspaces use the same navigation geometry for painting and pointer input.

public flow node_label(node: Node) -> string {
    return match node.kind { NodeKind.Agent => node.label, NodeKind.Tool(id) => node.label + "  #" + from_usize(id + 1) };
}

public flow node_status(node: Node) -> string {
    return match node.kind {
        NodeKind.Agent => status_text(node.status),
        NodeKind.Tool(_) => match node.status {
            Status.Working => "running", Status.Complete => "returned", Status.Waiting => "no result", _ => status_text(node.status),
        },
    };
}

public flow draw_card(input: Painter, card: Card, selected: string) -> Painter {
    var painter = input;
    let palette = input.palette;
    let chosen = card.value.id == selected;
    let surface = if chosen {
        palette.selected
    } else {
        palette.panel
    };
    let accent = if chosen {
        palette.accent
    } else {
        palette.rule
    };
    let border = fill_text(card.width - 2, '─');
    let middle = (if chosen { "┃" } else { "│" }) + fill_text(card.width - 2, ' ') + "│";
    painter = painter.put(card.at.x, card.at.y, "╭" + border + "╮", accent, surface);
    painter = painter.put(card.at.x, card.at.y + 5, "╰" + border + "╯", accent, surface);
    for dy in [1, 2, 3, 4] {
        painter = painter.put(card.at.x, card.at.y + dy, middle, accent, surface);
    }
    painter = painter.put(
        card.at.x + 2,
        card.at.y + 1,
        clipped(node_label(card.value), card.width - 4),
        palette.ink,
        surface,
        chosen
    );
    painter = painter.put(card.at.x + 2, card.at.y + 2, clipped(card.value.model, card.width - 4), palette.secondary, surface);
    painter = painter.put(
        card.at.x + 2,
        card.at.y + 3,
        status_glyph(card.value.status),
        status_color(palette, card.value.status),
        surface
    );
    painter = painter.put(
        card.at.x + 4,
        card.at.y
            + 3,
        clipped(node_status(card.value), card.width - 5),
        status_color(palette, card.value.status),
        surface
    );
    match card.value.context_percent {
        Some(value) => {
            let maximum = card.width - 14;
            let filled = maximum * value / 100;
            painter = painter.put(card.at.x + 2, card.at.y + 4, "ctx", palette.quiet, surface);
            painter = painter.put(card.at.x + 6, card.at.y + 4, fill_text(maximum, '━'), palette.rule, surface);
            painter = painter.put(
                card.at.x + 6,
                card.at.y + 4,
                fill_text(filled, '━'),
                if chosen {
                    palette.accent
                } else {
                    palette.jade
                },
                surface
            );
            painter = painter.put(
                card.at.x + card.width - 6,
                card.at.y + 4,
                from_usize(value) + "%",
                palette.secondary,
                surface
            );
        },
        None() => (),
    }
    return painter;
}

public flow dossier(input: Painter, state: Dashboard, size: Size, selected: string) -> Painter {
    var painter = input;
    let palette = input.palette;
    let x = rail_width(size) + 3;
    let top = size.rows - 8;
    let split = x + (size.columns - x) / 2;
    let left_width = split - x - 2;
    painter = painter.horizontal(x, top - 1, size.columns - x, palette.rule);

    painter = painter.put(split + 2, top, "Latest output", palette.quiet);
    match state.nodes.iter().find(item => item.id == selected) {
        Some(item) => {
            painter = painter.put(x, top, match item.kind { NodeKind.Agent => "Agent details", NodeKind.Tool(_) => "Tool details" }, palette.quiet);
            painter = painter.put(x, top + 2, clipped(node_label(item), left_width), palette.ink, "49", true);
            painter = painter.put(x, top + 3, clipped(item.task, left_width), palette.secondary);
            match item.status {
                Status.UsingTool(label) => { painter = painter.put(x, top + 4, clipped("Tool · " + label, left_width), palette.accent); },
                _ => (),
            }
            if item.branch != "" { painter = painter.put(x, top + 5, clipped(item.branch, left_width), palette.accent); }
            let skip = if item.output.len() > 3 { item.output.len() - 3 } else { 0 };
            for (index, line) in item.output.iter().skip(skip).enumerate() {
                painter = painter.put(split + 2, top + 2 + index, "│", palette.rule);
                painter = painter.put(split + 4, top + 2 + index, clipped(line, size.columns - split - 4), palette.secondary);
            }
            if item.output.is_empty() { painter = painter.put(split + 2, top + 2, "Awaiting output", palette.secondary); }
        },
        None() => (),
    }
    return painter;
}

public flow tool_capacity(size: Size) -> usize {
    if size.columns < 64 || size.rows < 18 { return 0; }
    return if size.columns < 100 || size.rows < 32 { (size.rows - 8) / 2 - 1 } else { (size.rows - 16) / 7 };
}

// A live conversation has one agent and a lane of calls. Position only the cards in view.

public flow tool_cards(state: Dashboard, desk: Desk, size: Size, selected: string) -> Array<Card> {
    let count = state.nodes.len() - 1;
    let lanes: usize = if count == 0 { 1 } else { 2 };
    let lane = (size.columns - 33 - (lanes - 1) * 8) / lanes;
    let width = std.math.min(34, lane);
    let x = 32 + (lane - width) / 2;
    let height = size.rows - 16;
    let root = state.nodes.get(0).unwrap();
    var result = [Card { value = root { model = desk.model }, at = Point { x, y = 3 + height / 2 }, width, ordinal = 1 }];
    let shown = std.math.min(count, tool_capacity(size));
    let focus = state.nodes.iter().position(node => node.id == selected).unwrap_or(0);
    let skip = if focus > shown { focus - shown } else { 0 };
    for (i, node) in state.nodes.iter().skip(1 + skip).take(shown).enumerate() {
        result = result.push(Card { value = node, at = Point { x = x + lane + 8, y = 3 + height * (i * 2 + 1) / (shown * 2) },
            width, ordinal = skip + i + 2 });
    }
    return result;
}

// The visible edges share a vertical trunk. Paint each straight run once.

public flow tool_routes(input: Painter, visible: Array<Card>) -> (Painter, Array<Trail>) {
    var painter = input;
    var trails: Array<Trail> = [];
    if visible.len() <= 1 { return (painter, trails); }
    let root = visible.get(0).unwrap();
    let first = visible.get(1).unwrap();
    let last = visible.get(visible.len() - 1).unwrap();
    let start = root.at.x + root.width;
    let origin = root.at.y + 2;
    let end = first.at.x - 1;
    let middle = (start + end) / 2;
    let top = std.math.min(first.at.y + 2, origin);
    let bottom = std.math.max(last.at.y + 2, origin);
    let color = painter.palette.rule;
    let branch = fill_text(end - middle - 1, '─') + "›";
    painter = painter.horizontal(start, origin, middle - start, color);
    var junctions: Map<usize, string> = Map.new();
    var y = top;
    while y <= bottom {
        let child = visible.iter().skip(1).any(card => card.at.y + 2 == y);
        let glyph = wire_glyph(Wire { at = Point { x = middle, y }, tip = false,
            left = y == origin, right = child, up = y > top, down = y < bottom });
        painter = painter.put(middle, y, glyph, color);
        junctions = junctions.insert(y, glyph);
        y = y + 1;
    }
    for target in visible.iter().skip(1) {
        painter = painter.put(middle + 1, target.at.y + 2, branch, color);
        if is_working(target.value.status) && is_working(root.value.status) {
            let cells = route(root, target).iter().map(at => Cell { at,
                glyph = if at.x == middle { junctions.get(at.y).unwrap() } else if at.x == end { "›" } else { "─" } }).collect();
            trails = trails.push(Trail { cells, phase = target.ordinal * 3 });
        }
    }
    return (painter, trails);
}

public flow dependency_routes(input: Painter, state: Dashboard, visible: Array<Card>) -> (Painter, Array<Trail>) {
    var painter = input;
    let palette = input.palette;
    var grid: Map<string, Wire> = Map.new();
    var moving: Array<Array<Point>> = [];
    for link in state.links {
        match (
            visible.iter().find(card => card.value.id == link.source),
            visible.iter().find(card => card.value.id == link.target)
        ) {
            (Some(source), Some(target)) => {
                let points = route(source, target);
                grid = add_route(grid, points);
                if is_working(target.value.status) { moving = moving.push(points); }
            },
            _ => (),
        }
    }
    for wire in grid.values() {
        painter = painter.put(wire.at.x, wire.at.y, wire_glyph(wire), palette.rule);
    }
    let trails = moving.iter().enumerate().map(
        pair => {
            let (index, points) = pair;
            return Trail {
                cells = points.iter().map(at => Cell {
                    at,
                    glyph = wire_glyph(grid.get(key(at)).unwrap())
                }).collect(),
                phase = index * 7
            };
        }
    ).collect();
    return (painter, trails);
}

public flow compose(state: Dashboard, desk: Desk, size: Size, selected: string, palette: Palette, background: Frame, interactive: bool = false) -> Scene {
    if size.columns < 100 || size.rows < 32 {
        return compact(state, desk, size, selected, palette, background);
    }
    var painter = Painter { palette, prefix = background.ansi, text = TextBuilder.new(), rows = background.layers[0]?.unwrap() };
    let x = rail_width(size) + 3;
    painter = painter.put(x, 4, "Agent topology", palette.ink, "49", true);
    let active = state.nodes.retain(item => is_working(item.status)).len();
    let detail = (if state.demo { from_usize(state.nodes.len()) + " nodes" } else { from_usize(state.nodes.len() - 1) + " tool calls" })
        + "  ·  " + from_usize(active) + " working";
    painter = painter.put(size.columns - display_width(detail).unwrap(), 4, detail, palette.secondary);
    let visible = if state.demo { cards(state, size, selected) } else { tool_cards(state, desk, size, selected) };
    let (wires, trails) = if state.demo { dependency_routes(painter, state, visible) } else { tool_routes(painter, visible) };
    painter = wires;
    for card in visible {
        if visible.len() == 1 && card.value.id == selected { continue; }
        painter = draw_card(painter, card, "");
    }
    if !state.demo && state.nodes.len() == 1 {
        painter = painter.put(x, size.rows - 10, if desk.tool_before > 0 { "Loading tool history…" } else { "No tool calls yet" }, palette.secondary);
    } else if visible.len() < state.nodes.len() {
        painter = painter.put(x, size.rows - 10, from_usize(state.nodes.len() - visible.len()) + " more nodes", palette.secondary);
    }
    painter = footer(painter, size,
        if interactive && state.demo { "Tab back   ↑↓ select   Drag to copy   space pause   ? keys" }
        else if interactive { "Tab conversation   ↑↓ select   Drag to copy" } else { "--agent ID   select" },
        if state.demo { "q quit" } else { "Ctrl+Q quit" });
    let canvas = painter.finish();
    let surface = Some(Surface { project = state.project, session = desk.session, pane = Pane.Graph, picker = Picker.Closed });
    return focus(
        Scene {
            shell = background, palette,
            background = Frame.empty(),
            canvas = canvas { surface },
            visible,
            trails,
            selected = "",
            pulses = [],
        },
        state,
        size,
        selected
    );
}

// Selection changes reuse the neutral canvas and routed edges. Re-layout only
// when a requested card is outside the current viewport or the terminal resized.

public flow select(scene: Scene, state: Dashboard, desk: Desk, size: Size, selected: string) -> Scene {
    if scene.selected == selected {
        return scene;
    }
    if !scene.visible.iter().any(card => card.value.id == selected) {
        return compose(state, desk, size, selected, scene.palette, scene.shell, true);
    }
    return focus(scene, state, size, selected);
}

public flow focus(scene: Scene, state: Dashboard, size: Size, selected: string) -> Scene {
    let palette = scene.palette;
    var painter = Painter {
        palette,
        prefix = "".utf8, text = TextBuilder.new(), rows = []
    };
    match scene.visible.iter().find(card => card.value.id == selected) {
        Some(card) => {
            painter = draw_card(painter, card, selected);
        },
        None() => (),
    }
    painter = dossier(painter, state, size, selected);
    let pulses = scene.visible.iter().filter_map(
        card => {
            if !is_working(card.value.status) {
                return None();
            }
            return Some(
                Pulse {
                    at = Point {
                        x = card.at.x + 2,
                        y = card.at.y + 3
                    },
                    surface = if card.value.id == selected {
                        palette.selected
                    } else {
                        palette.panel
                    },
                    phase = card.ordinal * 3,
                }
            );
        }
    ).collect();
    return scene {
        background = scene.canvas.over(painter.finish()),
        pulses,
        selected
    };
}

public flow head(trail: Trail, tick: usize) -> usize {
    return (tick + trail.phase) % (trail.cells.len() + 8);
}

impl Scene {
    public flow animated(self) -> bool { return !self.trails.is_empty() || !self.pulses.is_empty(); }
}

public flow animate(scene: Scene, tick: usize) -> Frame {
    let palette = scene.palette;
    var painter = Painter {
        palette,
        prefix = "".utf8, text = TextBuilder.new(), rows = []
    };
    // Restore all trails before painting any new particles, including crossings.
    if tick > 0 {
        for trail in scene.trails {
            let previous = head(trail, tick - 1);
            for offset in [0, 1, 2] {
                if previous >= offset {
                    match trail.cells.get(previous - offset) {
                        Some(cell) => {
                            painter = painter.put(cell.at.x, cell.at.y, cell.glyph, palette.rule);
                        },
                        None() => (),
                    }
                }
            }
        }
    }
    for trail in scene.trails {
        let current = head(trail, tick);
        for offset in [2, 1, 0] {
            if current >= offset {
                match trail.cells.get(current - offset) {
                    Some(cell) => {
                        let color = palette.trail.get(offset).unwrap();
                        painter = painter.put(cell.at.x, cell.at.y, if offset == 0 {
                            "•"
                        } else {
                            cell.glyph
                        }, color);
                    },
                    None() => (),
                }
            }
        }
    }
    for pulse in scene.pulses {
        let phase = (tick + pulse.phase) % 32;
        let level = if phase < 16 {
            phase / 2
        } else {
            (31 - phase) / 2
        };
        painter = painter.put(pulse.at.x, pulse.at.y, "●", palette.breath.get(level).unwrap(), pulse.surface);
    }
    return painter.finish();
}

public flow compact(state: Dashboard, desk: Desk, size: Size, selected: string, palette: Palette, background: Frame) -> Scene {
    var painter = Painter {
        palette,
        prefix = "".utf8, text = TextBuilder.new(), rows = []
    };
    painter.append(escape() + "0;49m" + escape() + "2J");
    var pulses: Array<Pulse> = [];
    if size.columns < 64 || size.rows < 18 {
        painter = painter.put(1, 1, clipped("NOMO · enlarge terminal to 64 × 18", size.columns), palette.accent);
        return Scene {
            shell = background, palette,
            background = painter.finish(),
            canvas = Frame.empty(),
            visible = [],
            trails = [],
            pulses,
            selected,
        };
    }
    painter = Painter { palette, prefix = background.ansi, text = TextBuilder.new(), rows = background.layers[0]?.unwrap() };
    let x = rail_width(size) + 3;
    let available = size.columns - x;
    let split = x + (if available > 65 { 23 } else { 16 });
    let detail = split + 2;
    let width = size.columns - detail;
    let capacity = (size.rows - 8) / 2;
    let focus = state.nodes.iter().position(item => item.id == selected).unwrap_or(0);
    let first = if focus >= capacity { focus + 1 - capacity } else { 0 };
    painter = painter.put(x, 4, "Agent topology", palette.ink, "49", true);
    painter = painter.vertical(split, 6, size.rows - 8, palette.rule);
    for (index, item) in state.nodes.iter().enumerate().skip(first).take(capacity) {
        let y = 6 + (index - first) * 2;
        let chosen = item.id == selected;
        let surface = if chosen { palette.selected } else { "49" };
        painter = painter.put(x, y, status_glyph(item.status), status_color(palette, item.status), surface);
        painter = painter.put(x + 2, y, fitted(node_label(item), split - x - 3),
            if chosen { palette.accent } else { palette.secondary }, surface, chosen);
        match item.status {
            Status.UsingTool(label) => { painter = painter.put(x + 2, y + 1, clipped(label, split - x - 3), palette.accent, surface); },
            _ => (),
        }
    }
    match state.nodes.iter().find(item => item.id == selected) {
        Some(item) => {
            painter = painter.put(detail, 6, clipped(node_label(item), width), palette.ink, "49", true);
            painter = painter.put(detail, 7, clipped(item.model, width), palette.quiet);
            painter = painter.put(detail, 9, status_glyph(item.status), status_color(palette, item.status));
            painter = painter.put(detail + 2, 9, clipped(node_status(item), width - 1), status_color(palette, item.status));
            painter = painter.put(detail, 10, clipped(item.task, width), palette.secondary);
            let parents: Array<string> = state.links.retain(link => link.target == selected).iter().map(link => link.source).collect();
            if !parents.is_empty() {
                painter = painter.put(detail, 11, clipped("From " + std.text.join(parents, ", "), width), palette.quiet);
            }
            painter = painter.put(detail, 13, "Latest output", palette.quiet);
            let shown = size.rows - 15;
            let skip = if item.output.len() > shown { item.output.len() - shown } else { 0 };
            for (index, line) in item.output.iter().skip(skip).enumerate() {
                painter = painter.put(detail, 14 + index, clipped(line, width), palette.secondary);
            }
            if is_working(item.status) {
                pulses = [Pulse { at = Point { x = detail, y = 9 }, surface = "49", phase = 0 }];
            }
        },
        None() => (),
    }
    painter = footer(painter, size,
        if state.demo { "Tab back   ↑↓ select   Drag to copy   space pause" } else { "Tab conversation   ↑↓ select" },
        if state.demo { "q quit" } else { "Ctrl+Q quit" });
    let canvas = painter.finish();
    let surface = Some(Surface { project = state.project, session = desk.session, pane = Pane.Graph, picker = Picker.Closed });
    return Scene {
        shell = background, palette,
        background = canvas { surface },
        canvas = Frame.empty(),
        visible = [],
        trails = [],
        pulses,
        selected,
    };
}

public flow agent_at(scene: Scene, state: Dashboard, size: Size, x: usize, y: usize) -> Option<string> {
    if size.columns < 64 || size.rows < 18 { return None(); }
    if size.columns < 100 || size.rows < 32 {
        let left = rail_width(size) + 3;
        let split = left + (if size.columns - left > 65 { 23 } else { 16 });
        let capacity = (size.rows - 8) / 2;
        let focus = state.nodes.iter().position(item => item.id == scene.selected).unwrap_or(0);
        let first = if focus >= capacity { focus + 1 - capacity } else { 0 };
        if x >= left && x < split && y >= 6 && y < 6 + capacity * 2 {
            return state.nodes.get(first + (y - 6) / 2).map(item => item.id);
        }
    } else {
        return scene.visible.iter().find(card => x >= card.at.x && x < card.at.x + card.width
            && y >= card.at.y && y < card.at.y + 6).map(card => card.value.id);
    }
    return None();
}

public flow status_color(palette: Palette, status: Status) -> string {
    return match status {
        Status.Working => palette.accent,
        Status.UsingTool(_) => palette.accent,
        Status.Complete => palette.jade,
        Status.Blocked => palette.blocked,
        Status.Failed => palette.failed,
        Status.Waiting => palette.quiet,
    };
}

public flow status_glyph(status: Status) -> string {
    return match status {
        Status.Complete => "◇",
        Status.Working => "●",
        Status.UsingTool(_) => "●",
        Status.Waiting => "○",
        Status.Blocked => "!",
        Status.Failed => "×",
    };
}
