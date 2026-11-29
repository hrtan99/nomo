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
