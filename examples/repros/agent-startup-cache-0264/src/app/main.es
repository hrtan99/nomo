module app.main;

type Answer = { text: string };

agent Coder = {};
impl Coder {
    public flow run(self) -> Answer {
        return perform infer<Answer>(Prompt.new().system(Trusted("Synthetic cache example.")));
    }
}

public flow main(args: Array<string>) -> i32 ![Agentic] {
    if !args.is_empty() {
        let answer = (Coder {}).run();
        return 1;
    }
    return 0;
}
