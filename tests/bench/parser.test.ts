import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseBenchmarkFile } from '../../src/bench/parser.js';

function writeTempYaml(content: string): string {
	const dir = mkdtempSync(join(tmpdir(), 'yardstiq-test-'));
	const path = join(dir, 'bench.yaml');
	writeFileSync(path, content, 'utf-8');
	return path;
}

describe('parseBenchmarkFile', () => {
	it('parses a valid benchmark file', () => {
		const suite = parseBenchmarkFile('tests/fixtures/test-benchmark.yaml');
		expect(suite.name).toBe('Test Benchmark');
		expect(suite.description).toBe('Minimal benchmark for testing');
		expect(suite.models).toEqual(['claude-sonnet', 'gpt-4o']);
		expect(suite.judge?.enabled).toBe(true);
		expect(suite.judge?.model).toBe('claude-sonnet');
		expect(suite.prompts).toHaveLength(2);
		expect(suite.prompts[0].name).toBe('Hello world');
		expect(suite.prompts[0].prompt).toBe('Say hello world');
		expect(suite.prompts[0].expectedContains).toEqual(['hello']);
		expect(suite.prompts[1].system).toBe('Be concise');
		expect(suite.prompts[1].maxTokens).toBe(256);
	});

	it('handles optional fields being absent', () => {
		const path = writeTempYaml(`
name: "Minimal"
models:
  - model-a
  - model-b
prompts:
  - name: "Test"
    prompt: "Hello"
`);
		const suite = parseBenchmarkFile(path);
		expect(suite.description).toBeUndefined();
		expect(suite.judge).toBeUndefined();
		expect(suite.prompts[0].system).toBeUndefined();
		expect(suite.prompts[0].criteria).toBeUndefined();
		expect(suite.prompts[0].expectedContains).toBeUndefined();
		expect(suite.prompts[0].maxTokens).toBeUndefined();
	});

	it('throws if name is missing', () => {
		const path = writeTempYaml(`
models:
  - a
  - b
prompts:
  - name: "Test"
    prompt: "Hello"
`);
		expect(() => parseBenchmarkFile(path)).toThrow('missing required field: "name"');
	});

	it('throws if models has fewer than 2 entries', () => {
		const path = writeTempYaml(`
name: "Bad"
models:
  - only-one
prompts:
  - name: "Test"
    prompt: "Hello"
`);
		expect(() => parseBenchmarkFile(path)).toThrow('at least 2 entries');
	});

	it('throws if models is missing', () => {
		const path = writeTempYaml(`
name: "Bad"
prompts:
  - name: "Test"
    prompt: "Hello"
`);
		expect(() => parseBenchmarkFile(path)).toThrow('at least 2 entries');
	});

	it('throws if prompts is empty', () => {
		const path = writeTempYaml(`
name: "Bad"
models:
  - a
  - b
prompts: []
`);
		expect(() => parseBenchmarkFile(path)).toThrow('at least 1 entry');
	});

	it('throws if prompt entry is missing name', () => {
		const path = writeTempYaml(`
name: "Bad"
models:
  - a
  - b
prompts:
  - prompt: "Hello"
`);
		expect(() => parseBenchmarkFile(path)).toThrow(
			'Prompt at index 0 missing required field: "name"',
		);
	});

	it('throws if prompt entry is missing prompt text', () => {
		const path = writeTempYaml(`
name: "Bad"
models:
  - a
  - b
prompts:
  - name: "Test"
`);
		expect(() => parseBenchmarkFile(path)).toThrow('missing required field: "prompt"');
	});

	it('throws for non-existent file', () => {
		expect(() => parseBenchmarkFile('/nonexistent/path.yaml')).toThrow();
	});

	it('parses prompts with criteria field', () => {
		const path = writeTempYaml(`
name: "With Criteria"
models:
  - model-a
  - model-b
prompts:
  - name: "Test"
    prompt: "Hello"
    criteria: "Be concise and accurate"
`);
		const suite = parseBenchmarkFile(path);
		expect(suite.prompts[0].criteria).toBe('Be concise and accurate');
	});

	it('throws for YAML that parses to a non-object', () => {
		const path = writeTempYaml('just a string');
		expect(() => parseBenchmarkFile(path)).toThrow('expected a YAML object');
	});

	it('throws for top-level YAML array', () => {
		const path = writeTempYaml('- item-a\n- item-b\n');
		expect(() => parseBenchmarkFile(path)).toThrow('expected a YAML object');
	});

	it('throws a clean error for null, primitive, or array prompt entries instead of TypeError', () => {
		for (const badEntry of ['null', '"just a string"', '[1, 2]']) {
			const path = writeTempYaml(`
name: "Bad Prompt"
models:
  - a
  - b
prompts:
  - ${badEntry}
`);
			expect(() => parseBenchmarkFile(path)).toThrow('Prompt at index 0 must be a YAML object');
		}
	});

	it('throws for invalid judge object or non-boolean judge.enabled', () => {
		for (const badJudge of ['null', '"yes"', '[true]']) {
			const path = writeTempYaml(`
name: "Bad Judge Object"
models:
  - a
  - b
judge: ${badJudge}
prompts:
  - name: "Test"
    prompt: "Hello"
`);
			expect(() => parseBenchmarkFile(path)).toThrow('invalid "judge" field');
		}

		const badEnabledPath = writeTempYaml(`
name: "Bad Judge Enabled"
models:
  - a
  - b
judge:
  enabled: "yes"
prompts:
  - name: "Test"
    prompt: "Hello"
`);
		expect(() => parseBenchmarkFile(badEnabledPath)).toThrow('judge.enabled');
	});

	it('parses judge with optional criteria and omitted model', () => {
		const path = writeTempYaml(`
name: "Judge Criteria"
models:
  - a
  - b
judge:
  enabled: true
  criteria: "Prefer accuracy"
prompts:
  - name: "Test"
    prompt: "Hello"
`);
		const suite = parseBenchmarkFile(path);
		expect(suite.judge).toEqual({
			enabled: true,
			model: undefined,
			criteria: 'Prefer accuracy',
		});
	});

	it('throws for non-positive, non-integer, or non-numeric maxTokens', () => {
		for (const badMaxTokens of ['-5', '1.5', '"256"']) {
			const path = writeTempYaml(`
name: "Bad Tokens"
models:
  - a
  - b
prompts:
  - name: "Test"
    prompt: "Hello"
    maxTokens: ${badMaxTokens}
`);
			expect(() => parseBenchmarkFile(path)).toThrow('invalid "maxTokens"');
		}
	});

	it('throws for invalid entries in models or expectedContains', () => {
		for (const badModel of ['123', '"   "']) {
			const path = writeTempYaml(`
name: "Bad Models"
models:
  - a
  - ${badModel}
prompts:
  - name: "Test"
    prompt: "Hello"
`);
			expect(() => parseBenchmarkFile(path)).toThrow('at least 2 entries');
		}

		for (const badExpected of ['"not-an-array"', '[123]']) {
			const path = writeTempYaml(`
name: "Bad Expected"
models:
  - a
  - b
prompts:
  - name: "Test"
    prompt: "Hello"
    expectedContains: ${badExpected}
`);
			expect(() => parseBenchmarkFile(path)).toThrow('invalid "expectedContains"');
		}
	});
});
