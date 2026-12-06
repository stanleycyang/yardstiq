import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import type { BenchmarkSuite } from '../core/types.js';

export function parseBenchmarkFile(filePath: string): BenchmarkSuite {
	const raw = readFileSync(filePath, 'utf-8');
	const data = parse(raw) as Record<string, unknown>;

	if (!data || typeof data !== 'object' || Array.isArray(data)) {
		throw new Error(`Invalid benchmark file: ${filePath} — expected a YAML object`);
	}

	if (!data.name || typeof data.name !== 'string') {
		throw new Error('Benchmark file missing required field: "name"');
	}

	if (
		!Array.isArray(data.models) ||
		data.models.length < 2 ||
		!data.models.every((m) => typeof m === 'string' && m.trim().length > 0)
	) {
		throw new Error('Benchmark file requires "models" array with at least 2 entries');
	}

	if (!Array.isArray(data.prompts) || data.prompts.length < 1) {
		throw new Error('Benchmark file requires "prompts" array with at least 1 entry');
	}

	for (let i = 0; i < data.prompts.length; i++) {
		const rawPrompt = data.prompts[i];
		if (!rawPrompt || typeof rawPrompt !== 'object' || Array.isArray(rawPrompt)) {
			throw new Error(`Prompt at index ${i} must be a YAML object`);
		}
		const p = rawPrompt as Record<string, unknown>;
		if (!p.name || typeof p.name !== 'string') {
			throw new Error(`Prompt at index ${i} missing required field: "name"`);
		}
		if (!p.prompt || typeof p.prompt !== 'string') {
			throw new Error(`Prompt "${p.name}" missing required field: "prompt"`);
		}
		if (
			p.maxTokens !== undefined &&
			(typeof p.maxTokens !== 'number' || !Number.isInteger(p.maxTokens) || p.maxTokens <= 0)
		) {
			throw new Error(`Prompt "${p.name}" has invalid "maxTokens": expected a positive integer`);
		}
		if (
			p.expectedContains !== undefined &&
			(!Array.isArray(p.expectedContains) ||
				!p.expectedContains.every((item) => typeof item === 'string'))
		) {
			throw new Error(`Prompt "${p.name}" has invalid "expectedContains": expected string[]`);
		}
	}

	let judge: BenchmarkSuite['judge'];
	if (data.judge !== undefined) {
		if (!data.judge || typeof data.judge !== 'object' || Array.isArray(data.judge)) {
			throw new Error('Benchmark file has invalid "judge" field: expected a YAML object');
		}
		const j = data.judge as Record<string, unknown>;
		if (typeof j.enabled !== 'boolean') {
			throw new Error('Benchmark file "judge.enabled" must be a boolean');
		}
		judge = {
			enabled: j.enabled,
			model: typeof j.model === 'string' ? j.model : undefined,
			criteria: typeof j.criteria === 'string' ? j.criteria : undefined,
		};
	}

	return {
		name: data.name,
		description: typeof data.description === 'string' ? data.description : undefined,
		models: data.models as string[],
		judge,
		prompts: (data.prompts as Record<string, unknown>[]).map((p) => ({
			name: p.name as string,
			prompt: p.prompt as string,
			system: typeof p.system === 'string' ? p.system : undefined,
			criteria: typeof p.criteria === 'string' ? p.criteria : undefined,
			expectedContains: Array.isArray(p.expectedContains)
				? (p.expectedContains as string[])
				: undefined,
			maxTokens: typeof p.maxTokens === 'number' ? p.maxTokens : undefined,
		})),
	};
}
