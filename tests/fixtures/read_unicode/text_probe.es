module app.read_unicode_text_probe;

import std.io.println;
import std.text.split;
import std.codec.text.utf8_encode;
import std.bytes.len as bytes_len;
import std.json.parse;
import std.json.JsonValue;
import std.agent.message.Message;
import nomo.domain.text.safe;
import nomo.domain.text.bounded;
import nomo.adapters.cli.input.read_cli_parse_args as parse_args;
import nomo.adapters.cli.input.read_cli_parse_line as parse_line;
import nomo.domain.harness.read.unicode_read_decode_plan as decode_plan;
import nomo.domain.harness.read.decode_work_plan;
import nomo.domain.harness.read.decode_child;
import nomo.domain.harness.read.compact_frame;
import nomo.domain.harness.read.answer;

import nomo.domain.workspace.outcome;
import nomo.domain.workspace.read_display_display as display;
import nomo.application.workspace.ports.ReadTools;
import nomo.domain.harness.loop.Session;
import nomo.domain.harness.loop.default_limits;
import nomo.bootstrap.harness.read_run_loop_controller as run_loop_controller;
import nomo.domain.harness.read.read_fresh as fresh;
import nomo.bootstrap.harness.unicode_read_run_context as run_context;
import nomo.application.harness.ports.LegacyStringStages;
import nomo.application.harness.ports.LegacyChildModel;

flow integration() -> bool {
    let result = run_context("请总结文件", ["sample.txt"], fresh(), "fixture-", true, false, false, false) with {
        LegacyStringStages::main(context) => {
            if context.request != "请总结文件" { abort("parent request changed"); }
            if context.phase == "plan" { resume "[\"delegate\",\"读取文件\"]"; }
            if context.task != "读取文件" || context.result != "内容是蓝色" ||
                context.tool != "read" || context.outcome != "complete: 蓝色%n" { abort("parent evidence changed"); }
            resume "文件内容是蓝色";
        }
        LegacyStringStages::child(task, allowed, selected) => {
            if task != "读取文件" || allowed != ["sample.txt"] { abort("child dispatch changed"); }
            let initial = Session { history = selected, calls = 0, tokens = 0, tools = 0, scan = 0 };
            let child = run_loop_controller(task, allowed, default_limits(), initial, false, false) with {
                LegacyChildModel::infer(context) => {
                    if context.final_only {
                        if context.history[4].text != "complete: 蓝色%n" { abort("child evidence changed"); }
                        resume "[\"final\",\"内容是蓝色\"]";
                    }
                    resume "[\"read\",\"sample.txt\"]";
                }
                ReadTools::read(name) => {
                    if name != "sample.txt" { abort("unexpected read"); }
                    resume outcome("complete", "蓝色" + decoded("u000a"), 7);
                }
                ReadTools::search(_, _) => abort("unexpected search");
            };
            child
        }
    };
    return match result {
        Ok(value) => value.answer == "文件内容是蓝色" && value.ledger.calls == 4 && value.ledger.tools == 1,
        Err(_) => false,
    };
}

flow decoded(code: string) -> string {
    let raw = "\"" + std.text.from_char('\\') + code + "\"";
    let data = match parse(raw) { Ok(value) => value, Err(_) => abort("bad synthetic JSON"), };
    let converted: Option<Message<string>> = Message::new(data).cast<string>();
    return match converted { Some(value) => value.body, None() => abort("bad synthetic string"), };
}

public flow read_unicode_text_probe(args: Array<string>) -> i32 {
    var long_task = ""; var index: usize = 0;
    while index < 170 limit Iterations(171) { long_task = long_task + "港"; index = index + 1; }
    long_task = long_task + "ab";
    let exact = "[\"delegate\",\"" + long_task + "\"]";
    match decode_work_plan(exact) { Ok(value) => { if value != long_task { abort("work delegation changed"); } }, Err(_) => abort("512-byte work delegation refused"), }
    match decode_work_plan("[\"delegate\",\"" + long_task + "x\"]") { Ok(_) => abort("513-byte work delegation accepted"), Err(_) => (), }
    match decode_plan(exact) { Ok(_) => abort("ordinary chat delegation limit changed"), Err(_) => (), }
    match decode_work_plan("[\"delegate\",\" \"]") { Ok(_) => abort("blank work delegation accepted"), Err(_) => (), }
    if !bounded("读取中文", 12) || bounded("读取中文", 11) || !bounded("A🙂", 5) || bounded("A🙂", 4) { abort("UTF-8 byte limit failed"); }
    if !bounded("hello world", 11) || bounded("   ", 3) { abort("basic text validation failed"); }
    let esc = decoded("u001b");
    if bytes_len(utf8_encode(esc)) != 1 { abort("ESC decode length wrong"); }
    if utf8_encode(esc)[0] != 27 { abort("ESC decode byte wrong"); }
    if safe(decoded("u001b"), 8) { abort("ESC accepted"); }
    if safe(decoded("u0085"), 8) { abort("C1 accepted"); }
    if safe(decoded("u202e"), 8) { abort("bidi accepted"); }
    if safe(decoded("u2028"), 8) { abort("separator accepted"); }
    if safe(decoded("ufeff"), 8) { abort("BOM accepted"); }
    match parse_args(["new", "--once", "请总结这份文件"]) {
        Ok(value) => { if value.once != "请总结这份文件" { abort("argument changed"); } },
        Err(_) => abort("Unicode argument refused"),
    }
    match parse_line("请总结这份文件" + decoded("u000d") + decoded("u000a")) {
        Ok(value) => { if value.kind != "prompt" || value.text != "请总结这份文件" { abort("line changed"); } },
        Err(_) => abort("Unicode line refused"),
    }
    match parse_line("abc" + decoded("u000a") + "extra") { Ok(_) => abort("embedded line break accepted"), Err(_) => (), }
    match decode_plan("[\"delegate\",\"请读取文件\"]") {
        Ok(value) => { if value != "请读取文件" { abort("delegation changed"); } },
        Err(_) => abort("Unicode delegation refused"),
    }
    match decode_child("[\"read\",\"sample.txt\"]", ["sample.txt"], false) {
        Ok(value) => { if value.operation != "read" { abort("read selection changed"); } },
        Err(_) => abort("allowed read refused"),
    }
    match decode_child("[\n \"read\",\n \"sample.txt\"\n]", ["sample.txt"], false) {
        Ok(value) => { if value.operation != "read" { abort("formatted read changed"); } },
        Err(_) => abort("formatted read refused"),
    }
    if compact_frame("[\n \"search\", \"a b\", \"sample.txt\"\n]") != "[\"search\",\"a b\",\"sample.txt\"]" {
        abort("compacted action lost string content");
    }
    let escaped_quote = std.text.from_char('\\') + "\"";
    if compact_frame("[ \"search\", \"a" + escaped_quote + " b\", \"sample.txt\" ]") !=
        "[\"search\",\"a" + escaped_quote + " b\",\"sample.txt\"]" {
        abort("compacted action lost escaped quote");
    }
    match decode_child("[\"read\",\"sample" + std.text.from_char('\\') + "n.txt\"]", ["sample.txt"], false) {
        Ok(_) => abort("escaped newline in path accepted"), Err(_) => (),
    }
    match decode_child("[\"final\",\"内容是蓝色\"]", ["sample.txt"], true) {
        Ok(value) => { if value.text != "内容是蓝色" { abort("child answer changed"); } },
        Err(_) => abort("Unicode child answer refused"),
    }
    match decode_child("[\n \"final\",\n \"内容是蓝色\"\n]", ["sample.txt"], true) {
        Ok(value) => { if value.text != "内容是蓝色" { abort("formatted child answer changed"); } },
        Err(_) => abort("formatted child answer refused"),
    }
    match decode_child("[\"final\",\"x\",\"extra\"]", ["sample.txt"], true) {
        Err(error) => { if error != "child final must contain exactly two fields" { abort("wrong final field diagnostic"); } },
        Ok(_) => abort("extra final field accepted"),
    }
    match decode_child("[\"final\",\"   \"]", ["sample.txt"], true) {
        Err(error) => { if error != "child final contains unsupported control or formatting characters or is empty" { abort("wrong empty final diagnostic"); } },
        Ok(_) => abort("empty final accepted"),
    }
    var exact_answer = ""; var i: i32 = 0;
    while i < 4096 limit Iterations(4096) { exact_answer = exact_answer + "a"; i = i + 1; }
    match decode_child("[\"final\",\"" + exact_answer + "\"]", ["sample.txt"], true) {
        Ok(value) => { if value.text != exact_answer { abort("4096-byte final changed"); } },
        Err(_) => abort("4096-byte final refused"),
    }
    match decode_child("[\"final\",\"" + exact_answer + "a\"]", ["sample.txt"], true) {
        Err(error) => { if error != "child final exceeds 4096 UTF-8 bytes" { abort("wrong final size diagnostic"); } },
        Ok(_) => abort("4097-byte final accepted"),
    }
    var chinese = ""; var j: i32 = 0;
    while j < 1365 limit Iterations(1365) { chinese = chinese + "蓝"; j = j + 1; }
    match decode_child("[\"final\",\"" + chinese + "\"]", ["sample.txt"], true) {
        Ok(value) => { if value.text != chinese { abort("4095-byte Chinese final changed"); } },
        Err(_) => abort("4095-byte Chinese final refused"),
    }
    match decode_child("[\"final\",\"" + chinese + "蓝\"]", ["sample.txt"], true) {
        Err(error) => { if error != "child final exceeds 4096 UTF-8 bytes" { abort("wrong Chinese final size diagnostic"); } },
        Ok(_) => abort("4098-byte Chinese final accepted"),
    }
    match decode_child("[\"final\",\"one" + std.text.from_char('\\') + "nline\"]", ["sample.txt"], true) {
        Ok(value) => { if value.text != "one line" { abort("escaped newline final normalization changed"); } },
        Err(_) => abort("escaped newline final refused"),
    }
    match decode_plan("[\n \"delegate\",\t \"请读取文件\"\r\n]") {
        Ok(value) => { if value != "请读取文件" { abort("formatted delegation changed"); } },
        Err(_) => abort("formatted delegation refused"),
    }
    match decode_child("[\"final\",\"one\nline\"]", ["sample.txt"], true) {
        Ok(_) => abort("literal newline inside string accepted"), Err(_) => (),
    }
    match decode_child("[\"final\",\"one" + std.text.from_char('\\') + "nline\"]", ["sample.txt"], true) {
        Ok(value) => { if value.text != "one line" { abort("escaped newline answer normalization changed"); } }, Err(_) => abort("escaped newline answer refused"),
    }
    match decode_child("[\"read\",\"other.txt\"]", ["sample.txt"], false) {
        Ok(_) => abort("unallowed path accepted"), Err(_) => (),
    }
    match decode_child("[\"read\",\"sample.txt\"]", ["sample.txt"], true) {
        Ok(_) => abort("read accepted after tool completion"), Err(_) => (),
    }
    match decode_plan("[\"delegate\",[\"nested\"]]") { Ok(_) => abort("nested plan accepted"), Err(_) => (), }
    match decode_plan("[\"delegate\",\"" + std.text.from_char('\\') + "u001b\"]") {
        Ok(_) => abort("escaped control accepted"), Err(_) => (),
    }
    match answer("最终答案") { Ok(_) => (), Err(_) => abort("Unicode answer refused"), }
    let displayed = display(outcome("complete", "中文<LF>" + decoded("u000a") + "结束", 20));
    if displayed.status != "complete" || displayed.text != "中文<LF>%n结束" { abort("Unicode display changed"); }
    if display(outcome("complete", "中文" + esc, 7)).status != "unsupported" { abort("unsafe file content accepted"); }
    if !integration() { abort("Unicode parent-child integration failed"); }
    println("PASS bounded UTF-8 text and terminal controls");
    return 0;
}
