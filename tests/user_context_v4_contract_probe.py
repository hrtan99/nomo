#!/usr/bin/env python3
"""Run the isolated v4 contract with synthetic identity handlers only."""
import argparse,hashlib,json,shutil,subprocess,tempfile
from pathlib import Path

ROOT=Path(__file__).resolve().parent.parent
MANIFEST='''[package]
name = "user-context-v4-contract-probe"
version = "0.0.0"
edition = "2026"
[source]
root = "src"
[runtime]
default_profile = "fixture"
[runtime.profiles.fixture]
boundary_policy = "user-context-v4-contract-probe"
[runtime.profiles.fixture.policy]
mode = "local-static"
rules = ["console=allow"]
[runtime.profiles.fixture.approval]
mode = "deny"
[[bin]]
name = "probe"
module = "app.contract_probe"
flow = "user_context_v4_probe"
profile = "fixture"
'''
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def snapshot(root):return {str(p.relative_to(root)):sha(p) for p in sorted(root.rglob('*.es')) if p.is_file() and not p.is_symlink()}
def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--etas',type=Path,required=True);parser.add_argument('--expected-cli-sha256',required=True);parser.add_argument('--evidence-dir',type=Path,required=True);args=parser.parse_args()
    assert args.etas.is_absolute() and args.etas.is_file() and not args.etas.is_symlink() and sha(args.etas)==args.expected_cli_sha256
    args.evidence_dir.mkdir(parents=True,exist_ok=True);out=Path(tempfile.mkdtemp(prefix='user-context-v4-',dir=args.evidence_dir));project=out/'project';project.mkdir()
    shutil.copytree(ROOT/'src',project/'src');(project/'src/app').mkdir();shutil.copyfile(ROOT/'tests/fixtures/user_context_v4/contract_probe.es',project/'src/app/contract_probe.es');(project/'etas.toml').write_text(MANIFEST)
    inputs=snapshot(project/'src');result={'status':'failed','scope':'synthetic identity handlers; no production mount observation or cross-process store','commands':[]};save=lambda:(out/'result.json').write_text(json.dumps(result,sort_keys=True,indent=2)+'\n')
    try:
        version=subprocess.run([str(args.etas),'--version'],capture_output=True,timeout=10);assert version.returncode==0 and version.stdout.decode().strip().startswith('etas 0.1.12')
        for label,command in [('check',[str(args.etas),'check','--all',str(project)]),('effects',[str(args.etas),'--format','json','effects',str(project),'--flow','user_context_v4_probe']),('run',[str(args.etas),'run',str(project),'--flow','user_context_v4_probe','--allow-effects'])]:
            p=subprocess.run(command,capture_output=True,timeout=240);(out/(label+'.stdout')).write_bytes(p.stdout);(out/(label+'.stderr')).write_bytes(p.stderr);result['commands'].append({'label':label,'exit':p.returncode});save()
            assert p.returncode==0 and not p.stderr
            if label=='check':assert p.stdout.decode()=='checked '+str(len(inputs))+' files\n'
            if label=='effects':
                items=json.loads(p.stdout)['items'];assert len(items)==1
                def actions(text):
                    assert text.startswith('[') and text.endswith(']')
                    return set(text[1:-1].split(', ')) if text!='[]' else set()
                assert actions(items[0]['requested_actions'])=={'Console.stdout_write','RootObservation.observe'} and actions(items[0]['default_actions'])=={'Console.stdout_write'}
                assert actions(items[0]['escaping_effects'])=={'Error<std.io.IOError>','Error<std.runtime.error.IndexError>'}
            if label=='run':assert p.stdout==b'PASS v4 pure identity and two-turn contract; no production root observation\n'
        assert snapshot(project/'src')==inputs and sha(args.etas)==args.expected_cli_sha256;result['status']='passed'
    except BaseException as e:result['failure_type']=type(e).__name__
    finally:
        try:
            names=('memory.max','memory.peak','memory.events','cpu.max','pids.max');res={n:(Path('/sys/fs/cgroup')/n).read_text().strip() for n in names};ev=dict(x.split() for x in res['memory.events'].splitlines());result['resources']=res
            if res['memory.max']!='4294967296' or res['cpu.max']!='400000 100000' or res['pids.max']!='256' or any(ev.get(k)!='0' for k in ('max','oom','oom_kill','oom_group_kill')):result['status']='failed'
        except Exception:result['status']='failed';result['resource_failure']=True
        save()
    print(json.dumps({'status':result['status'],'evidence':str(out)}));return 0 if result['status']=='passed' else 1
if __name__=='__main__':raise SystemExit(main())
