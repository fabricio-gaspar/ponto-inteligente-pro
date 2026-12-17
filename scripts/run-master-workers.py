#!/usr/bin/env python3
"""Run selected Master background tasks without exposing their secret in arguments."""

import os
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def main():
    raw = os.environ.get('MASTER_FUNCTIONS_BASE_URL', '')
    token = os.environ.get('MASTER_WORKER_TOKEN', '')
    key = os.environ.get('MASTER_PUBLIC_API_KEY', '')
    try:
        base = urlsplit(raw)
        local = os.environ.get('MASTER_ALLOW_LOCAL_HTTP') == 'true' and base.hostname in ('127.0.0.1', 'localhost', '::1')
        if (base.scheme != 'https' and not (base.scheme == 'http' and local)) or not base.hostname or base.username or base.password or base.query or base.fragment:
            raise ValueError()
        if any(part in ('.', '..') for part in base.path.split('/')):
            raise ValueError()
    except ValueError:
        raise SystemExit('Endereço do serviço inválido.')
    if not 32 <= len(token) <= 255 or any(char.isspace() for char in token):
        raise SystemExit('Credencial do trabalhador ausente ou inválida.')
    targets = []
    if os.environ.get('MASTER_RUN_AUTOMATIONS') == 'true':
        targets.append('master-jobs')
    if os.environ.get('MASTER_RUN_ASAAS') == 'true':
        targets.append('asaas-worker')
    if not targets:
        raise SystemExit('Nenhuma tarefa foi habilitada.')
    headers = {'x-master-worker-token': token}
    if key:
        headers.update({'apikey': key, 'authorization': 'Bearer ' + key})
    opener = build_opener(NoRedirect())
    failed = False
    for target in targets:
        request = Request(raw.rstrip('/') + '/' + target, headers=headers, data=b'', method='POST')
        try:
            with opener.open(request, timeout=30) as response:
                if response.status != 200:
                    raise HTTPError(request.full_url, response.status, 'Erro', response.headers, None)
            print(target + ': concluído')
        except HTTPError as error:
            failed = True
            print(target + ': HTTP ' + str(error.code), file=sys.stderr)
        except (URLError, TimeoutError, OSError):
            failed = True
            print(target + ': indisponível', file=sys.stderr)
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
