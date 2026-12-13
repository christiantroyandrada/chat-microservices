import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';

const repo = path.resolve(import.meta.dirname, '..');
const yaml = createRequire(path.join(repo, 'user-service', 'package.json'))('js-yaml');

function workflow(name) {
	return yaml.load(readFileSync(path.join(repo, '.github', 'workflows', name), 'utf8'));
}

function step(job, name) {
	const found = job.steps.find((candidate) => candidate.name === name);
	assert.ok(found, `missing ${name} step`);
	return found;
}

test('backend deployment verifies the VPS host key before sending credentials', () => {
	const deploy = step(workflow('deploy.yml').jobs.deploy, 'Deploy owned backend release');
	assert.match(deploy.with.fingerprint ?? '', /^SHA256:[A-Za-z0-9+/]{43}$/);
});

test('backend deployment runs both local checks before fetching production secrets', () => {
	const job = workflow('deploy.yml').jobs.deploy;
	const position = (name) => job.steps.indexOf(step(job, name));
	const fetch = position('Fetch secrets from Infisical');

	assert.ok(position('Validate release input') < fetch);
	assert.ok(position('Verify migration policy') < fetch);
	assert.ok(fetch < position('Deploy owned backend release'));
	assert.equal(step(job, 'Checkout release script').with['persist-credentials'], false);
});

test('backend release requires one exact SHA-256 digest for each image', () => {
	const validate = step(workflow('deploy.yml').jobs.deploy, 'Validate release input');
	const names = ['USER_DIGEST', 'CHAT_DIGEST', 'NOTIFICATION_DIGEST', 'NGINX_DIGEST', 'RELAY_DIGEST'];
	const digest = 'sha256:' + 'a'.repeat(64);
	const values = Object.fromEntries(names.map((name) => [name, digest]));
	const run = (overrides) => spawnSync('bash', ['-e', '-c', validate.run], {
		encoding: 'utf8',
		env: { PATH: process.env.PATH, ...values, ...overrides },
		timeout: 5000
	});

	const valid = run({});
	assert.equal(valid.status, 0, valid.stderr);
	for (const name of names) {
		const result = run({ [name]: digest + '\nextra' });
		assert.equal(result.status, 1, name);
		assert.match(result.stderr, /digest must be sha256/, name);
	}
});

test('backend release grants extra token permissions only to jobs that need them', () => {
	const ci = workflow('ci-main.yml');
	const audit = workflow('security-audit.yml');
	const jobPermissions = (config) => Object.fromEntries(
		Object.entries(config.jobs).filter(([, job]) => job.permissions)
			.map(([name, job]) => [name, job.permissions])
	);

	assert.deepEqual(ci.permissions, { contents: 'read' });
	assert.deepEqual(jobPermissions(ci), {
		'security-audit': { contents: 'read', 'security-events': 'write' },
		'docker-build': { contents: 'read', packages: 'write' },
		deploy: { contents: 'read', packages: 'read' }
	});
	assert.deepEqual(audit.permissions, { contents: 'read' });
	assert.deepEqual(jobPermissions(audit), { 'trivy-scan': { contents: 'read', 'security-events': 'write' } });
	assert.equal(ci.jobs['security-audit'].secrets, undefined);
});

test('backend test workflows pass only the three SonarCloud secrets', () => {
	const names = ['SONAR_TOKEN', 'SONAR_ORGANIZATION', 'SONAR_PROJECT_KEY'];
	const expected = Object.fromEntries(names.map((name) => [name, '${{ secrets.' + name + ' }}']));
	const unit = workflow('unit-tests.yml');

	for (const file of ['ci-main.yml', 'ci-feature.yml']) {
		assert.deepEqual(workflow(file).jobs['unit-tests'].secrets, expected);
	}
	assert.deepEqual(Object.keys(unit.on.workflow_call.secrets ?? {}).sort(), [...names].sort());
	assert.deepEqual(unit.jobs.sonar.secrets, expected);
});

test('secret scanning gates builds before dependencies are installed', () => {
	for (const [file, job] of [
		['ci-main.yml', 'build'],
		['ci-main.yml', 'relay-tests'],
		['ci-feature.yml', 'build']
	]) {
		const jobs = workflow(file).jobs;
		assert.equal(jobs['secret-scan'].uses, './.github/workflows/secret-scan.yml');
		assert.equal(jobs[job].needs, 'secret-scan');
	}
	const scan = workflow('secret-scan.yml');
	assert.deepEqual(scan.permissions, { contents: 'read' });
	const checkout = step(scan.jobs.scan, 'Checkout complete history');
	const run = step(scan.jobs.scan, 'Scan Git history and checked-out files');
	assert.equal(checkout.with['fetch-depth'], 0);
	assert.equal(checkout.with['persist-credentials'], false);
	assert.equal(run['continue-on-error'], undefined);
	assert.match(run.env.GITLEAKS_IMAGE, /^ghcr\.io\/gitleaks\/gitleaks@sha256:[a-f0-9]{64}$/);
	assert.match(run.run, /git --no-banner --redact=100.*--log-level=debug/);
	assert.match(run.run, /command aborted\|failed to scan Git repository\|stderr is not empty/);
	assert.ok(run.run.includes("Gitleaks did not finish scanning Git history."));
	assert.match(run.run, /dir --no-banner --redact=100/);
});

test('a zero-exit history scan only passes when Git finished scanning commits', () => {
	const { run } = step(workflow('secret-scan.yml').jobs.scan, 'Scan Git history and checked-out files');
	const directory = mkdtempSync(path.join(tmpdir(), 'secret-scan-'));
	try {
		writeFileSync(path.join(directory, 'docker'), `#!/bin/sh
for argument do
  case "$argument" in
    git) printf '%s\\n' "$HISTORY_LOG"; exit 0 ;;
    dir) printf '%s\\n' 'snapshot scanned'; exit 0 ;;
  esac
done
`, { mode: 0o700 });
		const execute = (historyLog) => spawnSync('bash', ['-eo', 'pipefail', '-c', run], {
			encoding: 'utf8',
			env: {
				...process.env,
				PATH: directory + path.delimiter + process.env.PATH,
				HISTORY_LOG: historyLog,
				GITHUB_WORKSPACE: repo
			}
		});
		const complete = execute('INF 4 commits scanned.\nINF no leaks found');
		assert.equal(complete.status, 0, complete.stderr);
		assert.match(complete.stdout, /snapshot scanned/);
		for (const outcome of ['DBG command aborted error="signal: bus error"\nINF 1 commits scanned.', 'INF 0 commits scanned.']) {
			const incomplete = execute(outcome);
			assert.equal(incomplete.status, 1);
			assert.match(incomplete.stderr, /did not finish scanning Git history/);
			assert.doesNotMatch(incomplete.stdout, /snapshot scanned/);
		}
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});

test('production npm and Trivy scans fail closed while keeping evidence uploads', () => {
	const securityAudit = workflow('security-audit.yml');
	const npmAudit = step(securityAudit.jobs['npm-audit'], 'Run npm audit');
	const trivyScan = step(
		securityAudit.jobs['trivy-scan'],
		'Run Trivy vulnerability scanner (SARIF)'
	);

	assert.equal(npmAudit.run, 'npm audit --omit=dev --audit-level=low');
	assert.equal(npmAudit['continue-on-error'], undefined);
	assert.equal(trivyScan.with['exit-code'], '1');
	assert.equal(trivyScan.with.severity, 'CRITICAL,HIGH');
	assert.equal(trivyScan.with['limit-severities-for-sarif'], true);
	assert.equal(trivyScan['continue-on-error'], undefined);
	for (const name of ['Upload audit report', 'Upload Trivy report']) {
		assert.equal(step(
			name.includes('audit')
				? securityAudit.jobs['npm-audit']
				: securityAudit.jobs['trivy-scan'],
			name
		).if, 'always()');
	}
});

test('nginx compatibility is checked after building and before its security scan', () => {
	const job = workflow('security-audit.yml').jobs['trivy-scan'];
	const check = step(job, 'Check nginx runtime compatibility');
	assert.equal(check.if, "matrix.service == 'nginx'");
	assert.equal(check.env.NGINX_TEST_IMAGE, 'nginx:test');
	assert.equal(check.run, 'node --test tests/nginx-image.check.mjs tests/image-digest-updater.check.mjs');
	assert.ok(job.steps.indexOf(check) > job.steps.indexOf(step(job, 'Build Docker image')));
	assert.ok(job.steps.indexOf(check) < job.steps.indexOf(step(job, 'Run Trivy vulnerability scanner (SARIF)')));
});

test('nginx uses the TCP healthcheck verified against its slim image', () => {
	const compose = yaml.load(readFileSync(path.join(repo, 'docker-compose.yml'), 'utf8'));
	assert.deepEqual(compose.services.nginx.healthcheck.test, ['CMD-SHELL', "if command -v nc >/dev/null 2>&1; then nc -z -w 2 127.0.0.1 8080; else timeout 2 bash -c '</dev/tcp/127.0.0.1/8080'; fi"]);
});

test('image publication waits for integration tests and the security audit', () => {
	const ci = workflow('ci-main.yml');
	const dependencies = ci.jobs['docker-build'].needs;

	assert.ok(Array.isArray(dependencies));
	assert.ok(dependencies.includes('integration-tests'));
	assert.ok(dependencies.includes('security-audit'));
	assert.ok(dependencies.includes('relay-tests'));
	const relayTests = ci.jobs['relay-tests'];
	assert.match(step(relayTests, 'Use Go 1.27.5').uses, /^actions\/setup-go@[a-f0-9]{40}$/);
	assert.equal(step(relayTests, 'Verify Go relay')['working-directory'], 'websocket-service');
	assert.match(step(relayTests, 'Verify Go relay').run, /go test -race \.\/\.\.\./);
	assert.match(step(relayTests, 'Verify Go relay').run, /go vet \.\/\.\.\./);
});

test('every published backend image is built once and scanned before any registry push', () => {
	const job = workflow('ci-main.yml').jobs['docker-build'];
	const publications = [];
	const scans = [];
	for (const [service, variable, id, label = service, tag = `chat-${service}:scan`, condition] of [
		['user-service', 'IMAGE_USER', 'build-user'],
		['chat-service', 'IMAGE_CHAT', 'build-chat'],
		['notification-service', 'IMAGE_NOTIFICATION', 'build-notification'],
		['nginx', 'IMAGE_NGINX', 'build-nginx'],
		['websocket-service', 'IMAGE_RELAY', 'publish-relay', 'Go relay', 'chat-websocket:scan']
	]) {
		const build = step(job, `Build ${label} for security scan`);
		assert.match(build.uses, /^docker\/build-push-action@[a-f0-9]{40}$/);
		assert.equal(build.with.context, `./${service}`);
		assert.equal(build.with.push, false);
		assert.equal(build.with.load, true);
		assert.equal(build.with.tags, tag);
		assert.equal(build.if, condition);
		const scan = step(job, `Scan ${label} release image`);
		assert.match(scan.uses, /^aquasecurity\/trivy-action@[a-f0-9]{40}$/);
		assert.equal(scan.with['image-ref'], tag);
		assert.equal(scan.with['exit-code'], '1');
		assert.equal(scan.with.severity, 'CRITICAL,HIGH');
		assert.equal(scan['continue-on-error'], undefined);
		assert.equal(scan.if, condition);
		assert.ok(job.steps.indexOf(build) < job.steps.indexOf(scan));
		scans.push(job.steps.indexOf(scan));
		const publish = step(job, `Publish ${label}`);
		assert.equal(publish.id, id);
		assert.equal(publish.uses, undefined);
		assert.equal(publish.if, condition);
		assert.doesNotMatch(publish.run, /docker (?:build|buildx)|\|\| true/);
		assert.equal(publish.env.SCAN_IMAGE, tag);
		assert.equal(publish.env.RELEASE_IMAGE, '${{ env.' + variable + ' }}');
		assert.ok(publish.run.includes('docker tag "$SCAN_IMAGE" "$RELEASE_IMAGE:$GITHUB_SHA"'));
		assert.ok(publish.run.includes('docker push "$RELEASE_IMAGE:$GITHUB_SHA"'));
		assert.doesNotMatch(publish.run, /RepoDigests|docker image inspect/);
		assert.ok(publish.run.includes('awk -v tag="$GITHUB_SHA:"'));
		assert.ok(publish.run.includes('<<< "$push_output"'));
		assert.ok(publish.run.includes('^sha256:[a-f0-9]{64}$'));
		assert.ok(publish.run.includes('echo "digest=$digest" >> "$GITHUB_OUTPUT"'));
		publications.push(job.steps.indexOf(publish));
	}
	assert.ok(Math.max(...scans) < Math.min(...publications));
	const builds = job.steps.filter(candidate => candidate.uses?.startsWith('docker/build-push-action@'));
	assert.equal(builds.length, publications.length);
});

test('release uses the built-in GitHub token without declaring a reserved caller secret', () => {
	const deploy = workflow('deploy.yml');
	const declared = Object.keys(deploy.on.workflow_call.secrets);
	assert.ok(!declared.some(name => name.toUpperCase() === 'GITHUB_TOKEN'), 'GitHub rejects the reserved GITHUB_TOKEN workflow_call secret');
	assert.equal(deploy.permissions.packages, 'read');
	assert.equal(step(deploy.jobs.deploy, 'Deploy owned backend release').env.GITHUB_TOKEN, '${{ secrets.GITHUB_TOKEN }}');
});

test('coverage artifacts cannot overwrite one another or silently omit a failing suite', () => {
	assert.match(step(workflow('ci-main.yml').jobs['verify-openapi-contracts'], 'Verify committed OpenAPI contracts').run,
		/node --test tests\/coverage-workflow\.test\.mjs tests\/security-workflow\.test\.mjs/);
	const unit = workflow('unit-tests.yml');
	const download = step(unit.jobs['merge-and-upload'], 'Download all LCOV artifacts');
	assert.equal(download.with['merge-multiple'], false);
	assert.equal(step(unit.jobs['unit-tests'], 'Upload LCOV (if present)').with['if-no-files-found'], 'error');
	assert.equal(step(unit.jobs['merge-and-upload'], 'Upload combined LCOV').with['if-no-files-found'], 'error');
	const run = step(unit.jobs['unit-tests'], 'Run tests (coverage optional)').run;
	assert.ok(!run.includes('--if-present'));
	assert.ok(!run.includes('if npm run coverage'), 'failed coverage tests must not fall back to a green unit run');
});

test('Sonar fails closed on missing coverage and waits for the server quality gate', () => {
	assert.equal(
		workflow('unit-tests.yml').jobs.sonar.if,
		"${{ inputs.coverage == 'true' && (github.event_name == 'pull_request' || github.ref == 'refs/heads/main') }}"
	);
	const job = workflow('sonar.yml').jobs['build-and-sonar'];
	assert.equal(step(job, 'Checkout').with?.['fetch-depth'], 0);
	assert.equal(step(job, 'Download combined LCOV artifact')['continue-on-error'], undefined);
	const scan = step(job, 'SonarCloud Scan');
	assert.equal(scan['continue-on-error'], undefined);
	assert.ok(scan.with.args.includes('-Dsonar.qualitygate.wait=true'));
	assert.equal(step(job, 'Download combined LCOV artifact').with.path, 'coverage');
	const prepare = step(job, 'Validate coverage file');
	assert.match(prepare.run, /test -s coverage\/combined-lcov\.info/);
});
