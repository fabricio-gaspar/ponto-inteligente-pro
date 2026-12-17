import http.server
import os
from pathlib import Path
import subprocess
import threading
import unittest


RUNNER = Path(__file__).with_name('run-master-workers.py')
TOKEN = 'test-token-' + 'x' * 40


class Receiver(http.server.BaseHTTPRequestHandler):
    received = []
    status = 200

    def log_message(self, *args):
        pass

    def do_POST(self):
        self.received.append((self.path, self.headers.get('x-master-worker-token')))
        self.send_response(self.status)
        if self.status == 302:
            self.send_header('Location', '/other')
        self.end_headers()


class WorkerRunnerTest(unittest.TestCase):
    def setUp(self):
        Receiver.received = []
        Receiver.status = 200
        self.server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Receiver)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.env = dict(os.environ, MASTER_WORKER_TOKEN=TOKEN,
                        MASTER_FUNCTIONS_BASE_URL=f'http://127.0.0.1:{self.server.server_port}/functions/v1',
                        MASTER_ALLOW_LOCAL_HTTP='true', MASTER_RUN_AUTOMATIONS='true', MASTER_RUN_ASAAS='true')

    def tearDown(self):
        self.server.shutdown()
        self.thread.join()
        self.server.server_close()

    def run_worker(self):
        return subprocess.run(['python3', str(RUNNER)], env=self.env, capture_output=True, text=True, timeout=10)

    def test_runs_selected_tasks_with_authentication(self):
        result = self.run_worker()
        self.assertEqual(result.returncode, 0)
        self.assertEqual(Receiver.received, [('/functions/v1/master-jobs', TOKEN), ('/functions/v1/asaas-worker', TOKEN)])
        self.assertNotIn(TOKEN, result.stdout + result.stderr)

    def test_refuses_redirects_and_insecure_nonlocal_urls(self):
        Receiver.status = 302
        self.env['MASTER_RUN_AUTOMATIONS'] = 'false'
        self.assertNotEqual(self.run_worker().returncode, 0)
        self.assertEqual([row[0] for row in Receiver.received], ['/functions/v1/asaas-worker'])
        self.env['MASTER_FUNCTIONS_BASE_URL'] = 'http://example.test/functions/v1'
        self.assertNotEqual(self.run_worker().returncode, 0)
        self.assertEqual(len(Receiver.received), 1)


if __name__ == '__main__':
    unittest.main()
