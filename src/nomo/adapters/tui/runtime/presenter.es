module nomo.adapters.tui.runtime.presenter;

import nomo.adapters.tui.components.composer.ComposerLayout;
import nomo.adapters.tui.core.ports.Dashboard;
import nomo.adapters.tui.core.ports.Desk;
import nomo.adapters.tui.core.ports.Draft;
import nomo.adapters.tui.core.ports.Event;
import nomo.adapters.tui.render.canvas.Frame;
import nomo.adapters.tui.runtime.ports.GraphKey;
import nomo.adapters.tui.core.ports.InputMode;
import nomo.adapters.tui.render.canvas.Painter;
import nomo.adapters.tui.render.theme.Palette;
import nomo.adapters.tui.core.ports.Pane;
import nomo.adapters.tui.core.ports.Picker;
import nomo.adapters.tui.runtime.ports.PresentationJobs;
import nomo.adapters.tui.core.ports.Progress;
import nomo.adapters.tui.core.session.RecentSessionLimit;
import nomo.adapters.tui.render.graph.Scene;
import nomo.adapters.tui.render.canvas.Screen;
import nomo.adapters.tui.core.ports.Session;
import nomo.adapters.tui.render.canvas.Size;
import nomo.adapters.tui.core.ports.Status;
import nomo.adapters.tui.render.canvas.Surface;
import std.text.TextBuilder;
import nomo.adapters.tui.render.transcript.TranscriptCache;
import nomo.adapters.tui.render.canvas.Viewport;
import nomo.adapters.tui.render.transcript.activity_rows;
import nomo.adapters.tui.render.graph.animate;
import nomo.adapters.tui.render.canvas.cell_width;
import nomo.adapters.tui.render.canvas.clipped;
import nomo.adapters.tui.render.graph.compact;
import nomo.adapters.tui.render.graph.compose;
import nomo.adapters.tui.components.composer.composer;
import nomo.adapters.tui.components.composer.composer_guide;
import nomo.adapters.tui.core.session.context_summary;
import nomo.adapters.tui.runtime.ports.endpoint;
import nomo.adapters.tui.render.canvas.escape;
import nomo.adapters.tui.render.canvas.footer;
import std.text.from_usize;
import nomo.adapters.tui.components.composer.input_status;
import nomo.adapters.tui.render.canvas.logo;
import nomo.adapters.tui.render.markdown as md;
import nomo.adapters.tui.render.canvas.measured_label;
import nomo.adapters.tui.components.workspace.picker_view;
import nomo.adapters.tui.components.composer.placeholder;
import nomo.adapters.tui.render.canvas.rail_width;
import nomo.adapters.tui.render.canvas.reading_left;
import nomo.adapters.tui.render.canvas.reading_width;
import nomo.adapters.tui.render.layout.row_color;
import nomo.adapters.tui.render.layout.row_surface;
import nomo.adapters.tui.components.workspace.shell;
import std.text.starts_with;
import nomo.adapters.tui.core.session.status;
import nomo.adapters.tui.render.transcript.transcript;
import nomo.adapters.tui.core.session.turn_phase;

public type ChromeKey = {
    project: string, demo: bool, session: string, title: string, sessions: Array<nomo.adapters.tui.core.ports.Choice>,
    pane: Pane, size: Size, palette: Palette
};

public type ConversationChrome = { key: ChromeKey, header: Frame, hint: string, frame: Frame };

impl ConversationChrome {
    // The mounted shell still contains the title, rail, and tabs. Only a
    // changed shortcut hint needs repainting before the transcript and editor.
    public flow mounted(self, old: ConversationChrome, base: Frame, height: usize) -> Option<Frame> {
        let size = self.key.size;
        if self.key != old.key || !base.surface.map(surface => surface.project == self.key.project
            && surface.session == self.key.session && surface.pane == Pane::Chat && surface.picker == Picker::Closed).unwrap_or(false)
            || !base.body.map(view => view.count > 0 && view.capacity == size.rows - 8 - height).unwrap_or(false) {
            return None();
        }
        let output = if self.hint == old.hint { "".utf8 } else {
            let clear = escape() + from_usize(size.rows) + ";" + from_usize(rail_width(size) + 3) + "H" + escape() + "0;49m" + escape() + "K";
            clear.utf8 + self.frame.ansi[self.header.ansi.length, self.frame.ansi.length)?.unwrap()
        };
        return Some(self.frame { ansi = output });
    }
}

public flow conversation_header(state: Dashboard, desk: Desk, size: Size, palette: Palette, background: Option<Frame>) -> Frame {
    var painter = shell(state, desk, size, palette, background);
    let x = reading_left(size);
    let width = reading_width(size);
    let activity = desk.pane == Pane::Activity;
    let title = if activity { "Run activity" } else { desk.title };
    let (meta, meta_width) = measured_label(desk.session, width / 3);
    painter = painter.put(x, 3, clipped(title, width - meta_width - 5), palette.ink, "49", true);
    if !activity { painter = painter.put(x + width - meta_width - 4, 3, "✎", palette.quiet); }
    painter = painter.put(x + width - meta_width, 3, meta, palette.quiet);
    return painter.finish();
}

public flow conversation_chrome(state: Dashboard, desk: Desk, size: Size, palette: Palette,
    status: string, background: Option<Frame>, previous: Option<ConversationChrome> = None()) -> ConversationChrome {
    let key = ChromeKey { project = state.project, demo = state.demo, session = desk.session,
        title = desk.title, sessions = desk.sessions, pane = desk.pane, size, palette };
    let hint = if state.demo { "Tab switch view   Drag to copy" }
        else if std.text.starts_with(status, "INPUT REQUESTED") { "Enter answer   Drag to copy" }
        else if std.text.contains(status, "Thinking") { "Enter send   Esc stop   Drag to copy" }
        else { "Enter send   / commands   @ files   Drag to copy" };
    let header = match previous.filter(saved => saved.key == key) {
        Some(saved) => {
            if saved.hint == hint { return saved; }
            saved.header
        },
        None() => conversation_header(state, desk, size, palette, background),
    };
    let painter = Painter { palette, prefix = header.ansi, text = TextBuilder::new(), rows = header.layers[0]?.unwrap() };
    let frame = footer(painter, size, hint, "Ctrl+Q quit").finish();
    return ConversationChrome { key, header, hint, frame };
}

public flow conversation(
    state: Dashboard,
    desk: Desk,
    size: Size,
    lines: Array<string>,
    partial: string,
    left: string,
    right: string,
    status: string,
    scroll: usize,
    palette: Palette,
    transcript_cache: Option<TranscriptCache> = None(), completion: usize = 0, layout: ComposerLayout = ComposerLayout::empty(), background: Option<Frame> = None(), loading: bool = false, prepared: Option<Frame> = None(), mounted: Option<Frame> = None()
) -> Frame {
    if size.columns < 64 || size.rows < 18 {
        return compact(state, desk, size, "nomo", palette, nomo.adapters.tui.components.workspace.graph_shell(state, desk, size, palette, background)).background;
    }
    let x = reading_left(size);
    let width = reading_width(size);
    let activity = desk.pane == Pane::Activity;
    let surface = Some(Surface { project = state.project, session = desk.session, pane = desk.pane, picker = desk.picker });
    if desk.picker != Picker::Closed {
        let painter = picker_view(shell(state, desk, size, palette, background), desk, x, 5, width, size.rows - 6);
        let frame = painter.finish();
        return frame { surface };
    }
    let chrome = match prepared { Some(frame) => frame, None() => conversation_chrome(state, desk, size, palette, status, background).frame };
    var painter = Painter { palette, prefix = chrome.ansi, text = TextBuilder::new(), rows = chrome.layers[0]?.unwrap() };
    let top: usize = 5;
    let capacity = size.rows - top - 3 - layout.height;
    let rows = match transcript_cache {
        Some(cache) => cache.layout.rows,
        None() => if activity { activity_rows(lines, partial, width, capacity + scroll).rows }
            else { transcript(desk, if width > 94 { 94 } else { width }, capacity + scroll, palette).rows },
    };
    let max_scroll = if rows.len() > capacity { rows.len() - capacity } else { 0 };
    let offset = if scroll > max_scroll { max_scroll } else { scroll };
    let end = rows.len() - offset;
    let start = if end > capacity {
        end - capacity
    } else {
        0
    };
    let source: ? ~ nomo.adapters.tui.render.canvas.TextRows = nomo.adapters.tui.render.transcript.TranscriptSurface {
        turns = transcript_cache.map(cache => cache.turns).unwrap_or(desk.turns), rows, activity, palette
    };
    let view = Viewport { source, paint = transcript_cache.map(cache => cache.paint), start, count = end - start, capacity, x, align_bottom = !activity };
    if rows.is_empty() && !activity && desk.queued.is_empty() && desk.pending == "" {
        if loading {
            painter = painter.put(x, top + capacity - 1, "Loading conversation…", palette.quiet);
        } else {
            let intro = top + capacity / 3;
            painter = logo(painter, x + 2, intro - 2, "49");
            painter = painter.put(x + 2, intro + 1, clipped("What would you like to work on?", width - 2), palette.ink, "49", true);
        }
    }
    match transcript_cache {
        Some(cache) => {
            let output = match mounted {
                Some(base) => {
                    let (delta, _) = cache.viewport(size, scroll, palette, base, layout.height, false, true);
                    delta
                },
                None() => cache.painted_rows(start, end, x, view.top()),
            };
            painter.append_bytes(output);
        },
        None() => {
            for (index, row) in rows.iter().skip(start).take(end - start).enumerate() {
                match row.source {
                    Some(source) => {
                        var column = x;
                        for part in source.fragments(row.text) {
                            painter = painter.put(column, view.top() + index, part.text, md.color(part.ink, palette));
                            column = column + cell_width(part.text);
                        }
                    },
                    None() => { painter = painter.put(x + row.indent, view.top() + index, row.text, row_color(row, activity, palette), row_surface(row, palette), row.speaker); },
                }
            }
        },
    }
    painter = composer_guide(painter, desk, size, left, right, status, completion, layout.height);
    let label = if std.text.starts_with(status, "READY") && !desk.unresolved.is_empty() {
        "RECOVERY REQUIRED  ·  Ctrl+R"
    } else { status };
    painter = input_status(painter, desk, size, label, layout.height);
    painter = composer(painter, size, layout, placeholder(state.demo, left, right, status));
    let frame = painter.finish();
    return frame { surface, body = Some(view) };
}

// Coordinates here are painter cells (one based), shared by live and demo input.

public type PageKey = { desk: Desk, lines: Array<string>, partial: string, draft: Draft,
    layout: ComposerLayout, scroll: usize, completion: usize, status: string };

public type SavedPage = { key: PageKey, frame: Frame };

// Prepare the agent page in idle time. One pending render bounds the work;
// a result can only be used with the exact session, data, size and palette.

public flow input_cursor(state: Session, size: Size, layout: ComposerLayout) -> bytes {
    let editing = state.input != InputMode::Ended && state.input != InputMode::Starting;
    return nomo.adapters.tui.components.composer.input_cursor(visible_desk(state), size, layout, editing);
}

public flow graph_scroll(state: Session, step: i32) -> Session {
    let limit = state.dashboard.nodes.len() - 1;
    let current = state.dashboard.nodes.iter().position(node => node.id == state.desk.graph_node).unwrap_or(0);
    let next = if step < 0 {
        let distance = usize { bits = (-step).bits };
        if distance < current { current - distance } else { 0 }
    } else { std.math.min(limit, current + usize { bits = step.bits }) };
    return state { desk = state.desk { graph_node = state.dashboard.nodes.get(next).unwrap().id } };
}

public flow visible_desk(state: Session) -> Desk {
    return if state.input == InputMode::Reply || state.input == InputMode::Ended {
        state.desk { pane = Pane::Activity }
    } else {
        match state.presented { Some(turns) => state.desk { turns }, None() => state.desk }
    };
}

public flow render(state: Session, size: Size, label: string, colors: Palette, cache: TranscriptCache, layout: ComposerLayout, background: Frame, prepared: Option<Frame> = None(), mounted: Option<Frame> = None()) -> Frame {
    return nomo.adapters.tui.runtime.presenter.conversation(
        state.dashboard,
        visible_desk(state),
        size,
        state.lines,
        state.partial,
        state.draft.left,
        state.draft.right,
        label,
        state.scroll,
        colors,
        Some(cache),
        state.completion, layout, Some(background),
        state.input == InputMode::Starting || match state.progress { Progress::Opening(_, _) => true, _ => false }, prepared, mounted
    );
}

public type Presenter = { histories: Map<usize, TranscriptCache>, chat_cache: TranscriptCache, activity_cache: TranscriptCache, presentation: Option<PresentationState> };
impl Presenter {
    public flow new() -> Presenter { return Presenter { histories = Map::new(), chat_cache = TranscriptCache::empty(), activity_cache = TranscriptCache::empty(), presentation = None() }; }
    public flow history(self, endpoint: usize) -> Option<TranscriptCache> = self.histories.get(endpoint);
    public flow remember(self, endpoint: usize, cache: TranscriptCache) -> Presenter {
        var histories = self.histories.insert(endpoint, cache);
        if histories.len() > RecentSessionLimit {
            let (oldest, _) = histories.iter().nth(0).unwrap();
            histories = histories.remove(oldest);
        }
        return self { histories };
    }
    public flow take_history(self, endpoint: usize) -> (Presenter, Option<TranscriptCache>) {
        return (self { histories = self.histories.remove(endpoint) }, self.histories.get(endpoint));
    }
}
// Cache the drawn frame and its hit-test geometry together. The terminal size
// and theme are shared by all pages and invalidate the cache on change.

public type PresentationState = { scene: Option<Scene>, graph_key: Option<GraphKey>, chrome: Option<ConversationChrome>, pages: Array<SavedPage>, background: Frame, background_size: Size, background_ink: string, display_cache: TranscriptCache, display_session: string, context_key: Option<(string, Option<nomo.application.conversation.ports.RequestContext>, Option<(string, usize)>)>, context_label: string, painted_phase: string };

public type FrameRequest = { state: Session, before: Session, size: Size, layout: ComposerLayout, colors: Palette, tick: usize, last_motion: std.runtime.time.Instant, redraw: bool, echo: bool, motion: bool, scroll_frame: bool, edit: bool, editor_first: bool, activity: bool, transcript_cache: TranscriptCache, continue_layout: bool, input_count: usize, incoming: Array<Event>, layout_frame: bool, update_body: bool, moved: bool, scrolling: bool, continue_scroll: bool };

public type PaintPlan = { state: Session, screen: Screen, bytes: bytes, graph: bool };
impl Presenter {
    public flow mount(self, background: Frame, size: Size, colors: Palette, cache: TranscriptCache) -> Presenter {
        return self { chat_cache = cache, presentation = Some(PresentationState { scene = None(), graph_key = None(), chrome = None(), pages = [], background, background_size = size, background_ink = colors.ink, display_cache = cache, display_session = "", context_key = None(), context_label = "", painted_phase = "" }) };
    }
    public flow projection(self, activity: bool = false) -> TranscriptCache {
        return if activity { self.activity_cache } else { self.chat_cache };
    }
    public flow store_projection(self, activity: bool, cache: TranscriptCache) -> Presenter {
        return if activity { self { activity_cache = cache } } else { self { chat_cache = cache } };
    }
    public flow scene(self) -> Option<Scene> = self.presentation.unwrap().scene;
    public flow background(self) -> Frame = self.presentation.unwrap().background;
    public flow matches(self, size: Size) -> bool = self.presentation.unwrap().background_size == size;
    public flow invalidate_chrome(self) -> Presenter { let value = self.presentation.unwrap(); return self { presentation = Some(value { chrome = None() }) }; }
    public flow plan<J ~ PresentationJobs>(self, request: FrameRequest, screen: Screen, jobs: J) -> (Presenter, PaintPlan) {
        var state = request.state;
        let before = request.before;
        let size = request.size;
        let layout = request.layout;
        let colors = request.colors;
        let tick = request.tick;
        let last_motion = request.last_motion;
        var redraw = request.redraw;
        let echo = request.echo;
        let motion = request.motion;
        let scroll_frame = request.scroll_frame;
        let edit = request.edit;
        let editor_first = request.editor_first;
        let activity = request.activity;
        let transcript_cache = request.transcript_cache;
        let continue_layout = request.continue_layout;
        let input_count = request.input_count;
        let incoming = request.incoming;
        let layout_frame = request.layout_frame;
        let update_body = request.update_body;
        let moved = request.moved;
        let scrolling = request.scrolling;
        let continue_scroll = request.continue_scroll;
        var screen = screen;
        let saved = self.presentation.unwrap();
        var scene = saved.scene;
        var graph_key = saved.graph_key;
        var chrome = saved.chrome;
        var pages = saved.pages;
        var background = saved.background;
        var background_size = saved.background_size;
        var background_ink = saved.background_ink;
        var display_cache = saved.display_cache;
        var display_session = saved.display_session;
        var context_key = saved.context_key;
        var context_label = saved.context_label;
        var painted_phase = saved.painted_phase;
        let graph = state.desk.pane == Pane::Graph && state.desk.picker == Picker::Closed
            && state.input != InputMode::Reply && state.input != InputMode::Ended;
        if graph && state.input == InputMode::Running {
            let agent = state.dashboard.nodes.get(0).unwrap();
            let status = match state.execution.tools {
                Some(label) => if label == "delegate_team" { Status::Working } else { Status::UsingTool(label) },
                None() => Status::Working,
            };
            if status != agent.status {
                state = state { dashboard = nomo.adapters.tui.core.session.update(state.dashboard,
                    nomo.adapters.tui.core.ports.DashboardEvent::NodeChanged(agent { status })) };
                redraw = true;
            }
        }
        if redraw || echo || scroll_frame {
            let desk = visible_desk(state);
            display_cache = if desk.pane == Pane::Chat && desk.picker == Picker::Closed && desk.session == display_session {
                transcript_cache.display(display_cache, size, state.scroll, layout.height)
            } else { transcript_cache };
            display_session = desk.session;
        }
        // Commit the frame once, with the hit-test geometry of all its layers.
        var paint = "".utf8;
        if echo {
            let (body, next) = display_cache.viewport(size, state.scroll, colors, screen.base, layout.height);
            let label = status(state, tick, last_motion);
            let editor = nomo.adapters.tui.components.composer.editor(state.desk, size, state.draft.left, state.draft.right, label, colors, state.completion, starts_with(before.draft.left, "/"), layout);
            let progress = nomo.adapters.tui.components.composer.progress(visible_desk(state), size, label, colors, layout.height);
            screen = screen { base = next, editor, status = progress };
            paint = body + editor.ansi + progress.ansi;
        } else if redraw {
            if background_size != size || background_ink != colors.ink {
                background = nomo.adapters.tui.components.workspace.shell_background(state.dashboard, size, colors);
                background_size = size;
                background_ink = colors.ink;
                pages = [];
                graph_key = None();
            }
            var mounted: Option<Frame> = None();
            let next = if graph {
                let key = GraphKey { model = state.desk.model, earlier = state.desk.tool_before > 0, dashboard = state.dashboard, session = state.desk.session, sessions = state.desk.sessions, size, ink = colors.ink };
                if graph_key != Some(key) {
                    scene = match jobs.lookup(key) {
                        Some(prepared) => Some(prepared),
                        None() => Some(compose(state.dashboard, state.desk, size, state.desk.graph_node, colors, nomo.adapters.tui.components.workspace.graph_shell(state.dashboard, state.desk, size, colors, Some(background)), true)),
                    };
                    graph_key = Some(key);
                }
                let current = nomo.adapters.tui.render.graph.select(scene.unwrap(), state.dashboard, state.desk, size, state.desk.graph_node);
                scene = Some(current);
                current.background.over(animate(current, tick))
            } else {
                let label = status(state, tick, last_motion);
                let desk = visible_desk(state);
                let prepared = if desk.picker == Picker::Closed && size.columns >= 64 && size.rows >= 18 {
                    let prepared = nomo.adapters.tui.runtime.presenter.conversation_chrome(state.dashboard, desk, size, colors, label, Some(background), chrome);
                    let patch = if desk.pane == Pane::Chat && input_count == 0 && !incoming.is_empty()
                        && !desk.turns.is_empty() {
                        match chrome {
                            Some(old) => prepared.mounted(old, screen.base, layout.height),
                            None() => None(),
                        }
                    } else { None() };
                    chrome = Some(prepared);
                    match patch {
                        Some(frame) => { mounted = Some(screen.base); Some(frame) },
                        None() => Some(prepared.frame),
                    }
                } else { None() };
                if mounted != None() || state.desk.picker != Picker::Closed || continue_layout {
                    render(state, size, label, colors, display_cache, layout, background, prepared, mounted)
                } else {
                    let thinking = state.input == InputMode::Running && std.text.contains(label, "Thinking…");
                    let key = PageKey { desk = desk { tool_before = 0, graph_node = "nomo" }, lines = if activity { state.lines } else { [] },
                        partial = if activity { state.partial } else { "" }, draft = state.draft, layout,
                        scroll = transcript_cache.limit(size, state.scroll, layout.height), completion = state.completion, status = if thinking { "Thinking…" } else { label } };
                    match pages.iter().find(page => page.key == key) {
                        Some(page) => if thinking {
                            page.frame.over(nomo.adapters.tui.components.composer.progress(desk, size, label, colors, layout.height))
                        } else { page.frame },
                        None() => {
                            let frame = render(state, size, label, colors, display_cache, layout, background, prepared);
                            // Keep at most two conversations' worth of chat and activity frames.
                            pages = pages.retain(page => page.key.desk.session != desk.session || page.key.desk.pane != desk.pane);
                            if pages.len() >= 4 { pages = pages.iter().skip(1).collect(); }
                            pages = pages.push(SavedPage { key, frame });
                            frame
                        },
                    }
                }
            };
            screen = Screen::new(next);
            paint = next.ansi;
        } else if graph && motion {
            let current = scene.unwrap();
            let movement = animate(current, tick);
            screen = screen { base = current.background, status = movement };
            paint = movement.ansi;
        } else if scroll_frame && state.desk.picker == Picker::Closed && size.columns >= 64 && size.rows >= 18 {
            let (output, next) = display_cache.viewport(size, state.scroll, colors, screen.base, layout.height, layout_frame && !update_body && !moved && !scrolling && !continue_scroll && state.scroll == 0, update_body);
            screen = screen { base = next };
            paint = output;
            if edit && !editor_first && state.draft != before.draft {
                let editor = nomo.adapters.tui.components.composer.editor(state.desk, size, state.draft.left, state.draft.right, status(state, tick, last_motion), colors, state.completion, starts_with(before.draft.left, "/"), layout);
                screen = screen { editor };
                paint = paint + editor.ansi;
            }
        } else if edit && !editor_first {
            let editor = nomo.adapters.tui.components.composer.editor(state.desk, size, state.draft.left, state.draft.right, status(state, tick, last_motion), colors, state.completion, starts_with(before.draft.left, "/"), layout);
            screen = screen { editor };
            paint = paint + editor.ansi;
        } else if motion && !graph {
            let status = nomo.adapters.tui.components.composer.progress(visible_desk(state), size, status(state, tick, last_motion), colors, layout.height);
            screen = screen { status };
            paint = status.ansi;
        }
        let phase = if state.desk.picker == Picker::Closed && visible_desk(state).pane == Pane::Chat {
            let progress = turn_phase(state);
            let turn = if progress == "" && transcript_cache.waiting() { "Formatting reply…" } else { progress };
            let history = if state.loading_before != None() { "Loading earlier messages…" }
                else if state.desk.earlier > 0 && state.scroll > 0 { "↑ Scroll up for earlier messages" }
                else { "" };
            let key = Some((state.desk.session, state.execution.context, state.saved_context));
            if key != context_key {
                context_key = key;
                context_label = context_summary(state, false);
            }
            std.text.join([history, turn, context_label].retain(part => part != ""), "  ·  ")
        } else { "" };
        let phase_changed = phase != painted_phase;
        if (phase_changed || ((echo || redraw) && phase != "")) && !graph && state.desk.picker == Picker::Closed && visible_desk(state).pane == Pane::Chat {
            let overlay = nomo.adapters.tui.components.composer.turn_phase(size, phase, colors);
            screen = screen { phase = overlay };
            paint = paint + overlay.ansi;
        }
        painted_phase = phase;
        if redraw || motion {
            let sidebar = nomo.adapters.tui.components.workspace.sidebar_progress(state.desk, size, tick, colors);
            screen = screen { sidebar };
            paint = paint + sidebar.ansi;
        }

        let presentation = PresentationState { scene, graph_key, chrome, pages, background, background_size, background_ink,
            display_cache, display_session, context_key, context_label, painted_phase };
        return (self { presentation = Some(presentation) }, PaintPlan { state, screen, bytes = paint, graph });
    }
}

public flow receive_updates(previous: Session, state: Session, incoming: Array<Event>, size: Size) -> (Session, bool, bool) {
    if incoming.is_empty() { return (state, false, false); }
    let old_desk = previous.desk;
    // A persisted transcript delta can follow the exact provisional reply
    // already on screen. Keep the header, composer and sidebar when their
    // inputs agree, just as for the provisional publication.
    let transcript_event = incoming.iter().any(event => match event {
        Event::StreamText(_, _, _) => true, Event::StreamClosed(_) => true, Event::Receiving(_, _, _) => true, Event::Workspace(frame) => !frame.reset, _ => false,
    });
    let update_body = transcript_event && old_desk.pane == Pane::Chat && state.desk.pane == Pane::Chat
        && old_desk.picker == Picker::Closed && (!old_desk.turns.is_empty() || old_desk.pending != "")
        && size.columns >= 64 && size.rows >= 18 && previous.input == state.input && previous.progress == state.progress
        && old_desk.session == state.desk.session && old_desk.title == state.desk.title
        && old_desk.sessions == state.desk.sessions && old_desk.projects == state.desk.projects
        && old_desk.unresolved == state.desk.unresolved && old_desk.queue_paused == state.desk.queue_paused;
    let redraw = incoming.iter().any(event => match event {
        Event::StreamText(_, _, _) => !update_body,
        Event::StreamClosed(_) => !update_body,
        Event::Receiving(_, _, _) => !update_body,
        Event::Workspace(frame) => frame.reset || !update_body,
        Event::Renamed(_, _) => old_desk.title != state.desk.title || old_desk.sessions != state.desk.sessions,
        Event::Titled(_, _) => old_desk.title != state.desk.title || old_desk.sessions != state.desk.sessions,
        Event::Output(_) => visible_desk(state).pane == Pane::Activity,
        Event::ModelTiming(_) => false,
        Event::ToolHistory(_, _, _) => visible_desk(state).pane == Pane::Graph,
        _ => true,
    });
    return (state, update_body, redraw);
}

public type ProjectionResult = {
    state: Session,
    continue_layout: bool,
    continue_scroll: bool,
    earlier: Option<i64>
};

impl Presenter {
    public flow project(self, state: Session, size: Size, height: usize, colors: Palette, activity: bool, layout_frame: bool) -> (Presenter, ProjectionResult) {
        var state = state;
        var cache = self.projection(activity);
        let covered = cache.limit(size, state.scroll, height);
        let target = if state.scroll - covered > 24 { covered + 24 } else { state.scroll };
        let chat = !activity && visible_desk(state).pane == Pane::Chat && state.desk.picker == Picker::Closed;
        let ahead = if chat { 6 } else { 0 };
        let requested = if layout_frame && !cache.needs_rows(size, target, height) { target + ahead } else { target };
        cache = cache.project(visible_desk(state), size, requested, state.lines, state.partial, colors, height, chat);
        var continue_layout = chat && cache.needs_rows(size, target + ahead, height);
        var continue_scroll = false;
        var earlier: Option<i64> = None();
        if state.desk.picker == Picker::Closed && visible_desk(state).pane != Pane::Graph {
            let desk = state.desk;
            if !activity {
                match state.earlier_page {
                    Some(page) => {
                        let turns = page.messages.iter().map(nomo.adapters.tui.core.session.turn).collect().extend(desk.turns);
                        state = state { earlier_page = None(), desk = desk { turns, earlier = page.earlier } };
                        cache = cache.prepend(turns, page.messages.len()).project(state.desk, size, target, state.lines, state.partial, colors, height, chat);
                        continue_layout = chat && cache.needs_rows(size, target + ahead, height);
                    },
                    None() => (),
                }
            }
            if !activity && state.desk.earlier > 0 && cache.needs_earlier(size, state.scroll, height) {
                if state.loading_before == None() {
                    earlier = Some(state.desk.earlier);
                    state = state { loading_before = earlier };
                }
            } else if target < state.scroll && !cache.needs_earlier(size, state.scroll, height) {
                continue_scroll = cache.limit(size, state.scroll, height) < state.scroll;
            } else if !continue_layout {
                state = state { scroll = cache.limit(size, state.scroll, height) };
            }
        }
        return (self.store_projection(activity, cache), ProjectionResult { state, continue_layout, continue_scroll, earlier });
    }
}
