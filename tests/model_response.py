"""OpenAI-compatible single-choice replies for Nomo's native model probes."""
import json


def completion(request, name, arguments, call_id, prompt_tokens=100, completion_tokens=20):
    if name is None:
        message = {'role': 'assistant', 'content': arguments['text']}
        finish = 'stop'
    else:
        assert any(tool['function']['name'] == name for tool in request['tools']), name
        call = {'id': call_id, 'type': 'function',
                'function': {'name': name, 'arguments': json.dumps(arguments)}}
        message = {'role': 'assistant', 'content': None, 'tool_calls': [call]}
        finish = 'tool_calls'
    return json.dumps({'choices': [{'message': message, 'finish_reason': finish}],
                       'usage': {'prompt_tokens': prompt_tokens, 'completion_tokens': completion_tokens,
                                 'total_tokens': prompt_tokens + completion_tokens}}).encode()
