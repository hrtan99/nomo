#!/usr/bin/env python3
"""Extend the reviewed SQLite fault observer with test-only Model/real File observations."""
import importlib.util
import json
import os
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[3]
PARENT = ROOT / 'tests/fixtures/session_continue/build_host.py'
spec = importlib.util.spec_from_file_location('continuation_recipe', PARENT)
parent = importlib.util.module_from_spec(spec)
spec.loader.exec_module(parent)
base_transform = parent.transform

SERVICES = r'''    fn model<'a>(&'a self, _: OperationContext, request: ModelRequest)
        -> HostFuture<'a, Result<ModelResponse, HostError>> {
        Box::pin(async move {
            let ordinal = self.model_calls.fetch_add(1, Ordering::SeqCst) + 1;
            assert!(self.memory_mutations.load(Ordering::SeqCst) >= 2, "Model before durable admission");
            assert!(!self.fault_fired.load(Ordering::SeqCst), "Model after uncertainty");
            self.trace.lock().unwrap().push(json!({"kind":"model", "ordinal":ordinal,
                "messages":format!("{:?}",request.messages), "max_tokens":request.options.max_output_tokens}));
            self.continuation_pause(if ordinal == 1 { "during-model-1" } else { "during-model-2" });
            if std::env::var("NOMO_MODEL_HOST_ERROR").ok().as_deref() == Some(if ordinal == 1 { "model-1" } else { "model-2" }) {
                return Err(HostError::new(HostErrorCode::ProviderUnavailable, "controlled model transport failure"));
            }
            let plans: Vec<String> = serde_json::from_str(&std::env::var("NOMO_MODEL_RESPONSES")
                .unwrap_or_else(|_| "[]".to_owned())).unwrap();
            let text = plans.get(ordinal - 1).expect("no unexpected Model retry").clone();
            Ok(ModelResponse { id: request.id, message: ModelMessage { role: ModelRole::Assistant,
                content: vec![ModelContent::Text(text)], tool_call_id: None, tool_calls: vec![] },
                tool_calls: vec![], usage: Some(ModelUsage { input_tokens: 10, output_tokens: 4, cost: None }) })
        })
    }

    fn filesystem<'a>(&'a self, operation: OperationContext, mut request: FilesystemRequest)
        -> HostFuture<'a, Result<FilesystemResponse, HostError>> {
        Box::pin(async move {
            let FilesystemOperation::Read { ref path } = request.operation else { return Err(self.denied("non-read File")); };
            if path.region.as_str() != "nomo.workspace.ReadOnlyRoot" ||
                !["docs/a.txt", "docs/b.txt"].contains(&path.relative.to_str().unwrap_or("")) {
                return Err(self.denied("File outside synthetic two-file fixture"));
            }
            // Embedded RunOptions do not install the ordinary profile broker.
            // This explicit test-only grant is equivalent to its read-only region;
            // the real pinned File client still checks grant, root and path.
            let root = self.fixture_root.clone();
            request.authority = AuthorityContext {
                grants: vec![HostActionGrant::allow_with_args("Fs", "read",
                    vec![ActionArgPattern::Exact(HostValue::String("nomo.workspace.ReadOnlyRoot".to_owned()))])],
                approvals: vec![], policy: Default::default(),
                sandbox: SandboxPolicy::allow_listed(FilesystemPolicy {
                    read_roots: vec![root], write_roots: vec![], delete_roots: vec![] },
                    NetworkPolicy::deny_all(), CommandPolicy::allow_trusted_programs(vec![]), DestructiveOpPolicy::deny_all()) };
            let ordinal = self.file_reads.fetch_add(1, Ordering::SeqCst) + 1;
            assert!(self.memory_mutations.load(Ordering::SeqCst) >= 2, "File before durable admission");
            assert!(!self.fault_fired.load(Ordering::SeqCst), "File after uncertainty");
            self.trace.lock().unwrap().push(json!({"kind":"file", "ordinal":ordinal, "operation":format!("{:?}",request.operation)}));
            self.continuation_pause("before-file-read");
            let response = self.filesystem.execute_scoped(request, &operation).await?;
            self.trace.lock().unwrap().push(json!({"kind":"file_result", "ordinal":ordinal, "result":format!("{:?}",response.result)}));
            self.continuation_pause("after-file-read");
            if std::env::var("NOMO_MODEL_HOST_ERROR").ok().as_deref() == Some("file-ack") {
                self.fault_fired.store(true, Ordering::SeqCst);
                self.trace.lock().unwrap().push(json!({"kind":"file_acknowledgement_dropped", "actual_file_read":true}));
                return Err(HostError::new(HostErrorCode::ProviderUnavailable, "lost response after actual File read"));
            }
            Ok(response)
        })
    }
'''


def transform(source):
    source = base_transform(source)
    replacements = [
        ('    fault: String,', '    filesystem: LocalFilesystemClient,\n    fixture_root: WorkspaceRoot,\n    model_calls: AtomicUsize,\n    file_reads: AtomicUsize,\n    fault: String,'),
        ('        Ok(Self {', '''        let mut regions = WorkspaceRegionRegistry::default();
        let fixture_root = WorkspaceRoot::new("/model-tool-fixture")?;
        regions.insert(WorkspaceRegionId::new("nomo.workspace.ReadOnlyRoot")?, fixture_root.clone())?;
        Ok(Self { fixture_root, filesystem: LocalFilesystemClient::new(regions), model_calls: AtomicUsize::new(0), file_reads: AtomicUsize::new(0),'''),
        ('            memory: true, session: true, console: true,', '            memory: true, session: true, console: true, model: true, filesystem: true,'),
        ('    deny_service!(model, ModelRequest, ModelResponse);', SERVICES),
        ('    deny_service!(filesystem, FilesystemRequest, FilesystemResponse);', ''),
        ('"memory_mutations":self.memory_mutations.load(Ordering::SeqCst),',
         '"model_calls":self.model_calls.load(Ordering::SeqCst), "file_reads":self.file_reads.load(Ordering::SeqCst),\n            "memory_mutations":self.memory_mutations.load(Ordering::SeqCst),'),
        ('        "memory_mutations":host.memory_mutations.load(Ordering::SeqCst),',
         '        "model_calls":host.model_calls.load(Ordering::SeqCst), "file_reads":host.file_reads.load(Ordering::SeqCst),\n        "memory_mutations":host.memory_mutations.load(Ordering::SeqCst),'),
        ('            let (_, marker) = fields.iter_mut().find(|(name, _)| name == "save_id")',
         '''            let nested = fields.iter().position(|(name, _)| name == "row");
            let fields = if let Some(index) = nested {
                let HostValue::Record(nested) = &mut fields[index].1 else { unreachable!() }; nested
            } else { fields };
            let (_, marker) = fields.iter_mut().find(|(name, _)| name == "save_id")'''),
    ]
    for old, new in replacements:
        assert source.count(old) == 1, old
        source = source.replace(old, new)
    return source


def main():
    evidence = Path(os.environ['NOMO_TEST_EVIDENCE'])
    existing = set(evidence.glob('continue-host-build-*'))
    parent.transform = transform
    parent.__file__ = __file__
    parent.main()
    created = set(evidence.glob('continue-host-build-*')) - existing
    assert len(created) == 1
    directory = created.pop()
    retained = directory / 'parent-recipe.py'
    shutil.copyfile(PARENT, retained)
    identity = json.loads((directory / 'identity.json').read_text())
    identity['sources']['parent-recipe.py'] = parent.digest(retained)
    identity['scope'] = 'test-only controlled Model replies, real pinned read-only File and SQLite; ordinary CLI/graph unchanged'
    (directory / 'identity.json').write_text(json.dumps(identity, indent=2))
    print('PASS model-session observer ' + str(directory / 'identity.json'), flush=True)


if __name__ == '__main__':
    main()
