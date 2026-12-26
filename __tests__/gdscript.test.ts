/**
 * GDScript (Godot) extraction and resolution.
 *
 * The fixture project holds player.gd and weapon.gd: class_name, extends, an
 * inner class, functions (static and coroutine), a signal, an enum, constants,
 * member variables, typed member calls, a literal preload import, Class.new()
 * construction and a call from one function to another.
 */
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { CodeGraph } from '../src';
import { extractFromSource } from '../src/extraction';
import { detectLanguage, isLanguageSupported, getSupportedLanguages, initGrammars, loadGrammarsForLanguages } from '../src/extraction/grammars';

beforeAll(async () => {
  await initGrammars();
  await loadGrammarsForLanguages(['gdscript']);
});

const FIXTURE_DIR = path.join(__dirname, 'fixtures', 'gdscript');

function readFixture(name: string): string {
  return fs.readFileSync(path.join(FIXTURE_DIR, name), 'utf8');
}

describe('GDScript language support', () => {
  it('detects .gd files and reports GDScript as supported', () => {
    expect(detectLanguage('player.gd')).toBe('gdscript');
    expect(detectLanguage('scripts/weapon.gd')).toBe('gdscript');
    expect(isLanguageSupported('gdscript')).toBe(true);
    expect(getSupportedLanguages()).toContain('gdscript');
  });
});

describe('GDScript extraction', () => {
  const playerSource = readFixture('player.gd');
  const weaponSource = readFixture('weapon.gd');

  it('extracts the script class, extends, inner class, signal, enum, const and members', () => {
    const result = extractFromSource('player.gd', playerSource);

    const player = result.nodes.find((n) => n.kind === 'class' && n.name === 'Player');
    expect(player).toBeDefined();
    expect(player?.language).toBe('gdscript');

    expect(result.unresolvedReferences.some(
      (r) => r.fromNodeId === player!.id && r.referenceKind === 'extends' && r.referenceName === 'CharacterBody2D'
    )).toBe(true);

    const inventory = result.nodes.find((n) => n.kind === 'class' && n.name === 'Inventory');
    expect(inventory).toBeDefined();
    expect(result.unresolvedReferences.some(
      (r) => r.fromNodeId === inventory!.id && r.referenceKind === 'extends' && r.referenceName === 'RefCounted'
    )).toBe(true);
    const slots = result.nodes.find((n) => n.name === 'slots' && n.kind === 'variable');
    expect(slots).toBeDefined();

    const signal = result.nodes.find((n) => n.kind === 'property' && n.name === 'health_changed');
    expect(signal).toBeDefined();

    const state = result.nodes.find((n) => n.kind === 'enum' && n.name === 'State');
    expect(state).toBeDefined();
    const members = result.nodes.filter((n) => n.kind === 'enum_member').map((n) => n.name);
    expect(members).toEqual(expect.arrayContaining(['IDLE', 'RUN', 'ATTACK']));

    const maxHealth = result.nodes.find((n) => n.kind === 'constant' && n.name === 'MAX_HEALTH');
    expect(maxHealth).toBeDefined();
    const health = result.nodes.find((n) => n.kind === 'variable' && n.name === 'health');
    expect(health).toBeDefined();
    const weapon = result.nodes.find((n) => n.kind === 'variable' && n.name === 'weapon');
    expect(weapon).toBeDefined();
  });

  it('extracts functions as methods with signature, return type, static and await detection', () => {
    const result = extractFromSource('player.gd', playerSource);

    const ready = result.nodes.find((n) => n.kind === 'method' && n.name === '_ready');
    expect(ready).toBeDefined();
    expect(ready?.signature).toBe('() -> void');
    expect(ready?.qualifiedName).toBe('Player::_ready');

    const takeDamage = result.nodes.find((n) => n.kind === 'method' && n.name === 'take_damage');
    expect(takeDamage).toBeDefined();
    expect(takeDamage?.signature).toBe('(amount: int) -> void');

    const create = result.nodes.find((n) => n.kind === 'method' && n.name === 'create');
    expect(create).toBeDefined();
    expect(create?.isStatic).toBe(true);
    expect(create?.returnType).toBe('Player');

    const process = result.nodes.find((n) => n.kind === 'method' && n.name === '_process');
    expect(process?.isAsync).toBe(true);
    expect(ready?.isAsync).toBe(false);

    const addItem = result.nodes.find((n) => n.kind === 'method' && n.name === 'add_item');
    expect(addItem?.signature).toBe('(item_name: String) -> bool');
  });

  it('extracts preload as an import and calls/coroutine calls as references', () => {
    const result = extractFromSource('player.gd', playerSource);
    const ready = result.nodes.find((n) => n.kind === 'method' && n.name === '_ready')!;

    const imported = result.nodes.find((n) => n.kind === 'import' && n.name === 'res://weapon.gd');
    expect(imported).toBeDefined();
    expect(result.unresolvedReferences.some(
      (r) => r.referenceKind === 'imports' && r.referenceName === 'res://weapon.gd'
    )).toBe(true);
    // preload() itself is not recorded as a call
    expect(result.unresolvedReferences.some(
      (r) => r.referenceKind === 'calls' && r.referenceName === 'preload'
    )).toBe(false);

    // a call from one function to another
    expect(result.unresolvedReferences.some(
      (r) => r.fromNodeId === ready.id && r.referenceKind === 'calls' && r.referenceName === 'take_damage'
    )).toBe(true);
    // typed member call
    expect(result.unresolvedReferences.some(
      (r) => r.fromNodeId === ready.id && r.referenceKind === 'calls' && r.referenceName === 'fresh.fire'
    )).toBe(true);
    // Class.new() construction
    expect(result.unresolvedReferences.some(
      (r) => r.fromNodeId === ready.id && r.referenceKind === 'instantiates' && r.referenceName === 'Weapon'
    )).toBe(true);

    const takeDamage = result.nodes.find((n) => n.kind === 'method' && n.name === 'take_damage')!;
    expect(result.unresolvedReferences.some(
      (r) => r.fromNodeId === takeDamage.id && r.referenceKind === 'calls' && r.referenceName === 'weapon.fire'
    )).toBe(true);
  });

  it('names the script class from the file stem when there is no class_name', () => {
    const result = extractFromSource('scripts/enemy.gd', 'extends Node\n\nfunc attack() -> void:\n\tpass\n');
    const enemy = result.nodes.find((n) => n.kind === 'class' && n.name === 'enemy');
    expect(enemy).toBeDefined();
    expect(result.unresolvedReferences.some(
      (r) => r.fromNodeId === enemy!.id && r.referenceKind === 'extends' && r.referenceName === 'Node'
    )).toBe(true);
    expect(result.nodes.some((n) => n.kind === 'method' && n.name === 'attack')).toBe(true);
  });

  it('handles extends with a string script path and load() imports', () => {
    const source = `extends "res://actors/base.gd"\n\nconst Other = load("res://weapon.gd")\n\nfunc ping() -> void:\n\tpass\n`;
    const result = extractFromSource('scripts/child.gd', source);
    const child = result.nodes.find((n) => n.kind === 'class' && n.name === 'child');
    expect(child).toBeDefined();
    expect(result.unresolvedReferences.some(
      (r) => r.fromNodeId === child!.id && r.referenceKind === 'extends' && r.referenceName === 'res://actors/base.gd'
    )).toBe(true);
    expect(result.nodes.some((n) => n.kind === 'import' && n.name === 'res://weapon.gd')).toBe(true);
  });

  it('extracts Weapon methods', () => {
    const result = extractFromSource('weapon.gd', weaponSource);
    expect(result.nodes.find((n) => n.kind === 'class' && n.name === 'Weapon')).toBeDefined();
    expect(result.nodes.find((n) => n.kind === 'method' && n.name === 'fire')).toBeDefined();
    expect(result.nodes.find((n) => n.kind === 'method' && n.name === 'reload')).toBeDefined();
    expect(result.nodes.find((n) => n.kind === 'property' && n.name === 'fired')).toBeDefined();
  });
});

describe('GDScript resolution', () => {
  let root = '';
  let cg: CodeGraph;

  beforeAll(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-gdscript-'));
    fs.writeFileSync(path.join(root, 'player.gd'), readFixture('player.gd'));
    fs.writeFileSync(path.join(root, 'weapon.gd'), readFixture('weapon.gd'));
    fs.mkdirSync(path.join(root, 'actors'), { recursive: true });
    fs.writeFileSync(path.join(root, 'actors', 'base.gd'), 'class_name Base\nextends Node\n\nfunc ping() -> void:\n\tpass\n');
    fs.writeFileSync(path.join(root, 'actors', 'child.gd'), [
      'extends "res://actors/base.gd"',
      '',
      'class Inner extends Base:',
      '\tpass',
      '',
      'func run() -> void:',
      '\tping()',
      '',
    ].join('\n'));
    // Godot's cache folder must not be indexed.
    fs.mkdirSync(path.join(root, '.godot'), { recursive: true });
    fs.writeFileSync(path.join(root, '.godot', 'cached.gd'), 'class_name Cached\nfunc hidden() -> void:\n\tpass\n');
    cg = await CodeGraph.init(root, { index: true });
  });

  afterAll(() => {
    cg?.close();
    if (root) fs.rmSync(root, { recursive: true, force: true });
  });

  function node(file: string, name: string, kind?: string) {
    return cg.getNodesInFile(file).find((n) => n.name === name && (!kind || n.kind === kind));
  }

  it('indexes .gd files and skips .godot', () => {
    const files = cg.getNodesByKind('file').map((n) => n.filePath).sort();
    expect(files).toEqual(['actors/base.gd', 'actors/child.gd', 'player.gd', 'weapon.gd']);
  });

  it('resolves preload("res://...") to the imported script file', () => {
    const ids = cg.getNodesInFile('player.gd').map((n) => n.id);
    const imports = cg.getOutgoingEdgesFrom(ids, ['imports']).map((e) => {
      const target = cg.getNode(e.target)!;
      return `${target.kind}:${target.filePath}`;
    });
    expect(imports).toContain('file:weapon.gd');
  });

  it('resolves a call from one function to another in the same script', () => {
    const ready = node('player.gd', '_ready', 'method')!;
    const targets = cg.getOutgoingEdgesFrom([ready.id], ['calls']).map((e) => cg.getNode(e.target)!);
    expect(targets.some((t) => t.kind === 'method' && t.name === 'take_damage' && t.filePath === 'player.gd')).toBe(true);
  });

  it('resolves typed member calls through the declared member type', () => {
    const takeDamage = node('player.gd', 'take_damage', 'method')!;
    const targets = cg.getOutgoingEdgesFrom([takeDamage.id], ['calls']).map((e) => cg.getNode(e.target)!);
    expect(targets.some((t) => t.kind === 'method' && t.name === 'fire' && t.filePath === 'weapon.gd')).toBe(true);
  });

  it('resolves x := Type.new() and x = Type.new() receiver types', () => {
    const ready = node('player.gd', '_ready', 'method')!;
    const targets = cg.getOutgoingEdgesFrom([ready.id], ['calls']).map((e) => cg.getNode(e.target)!);
    expect(targets.some((t) => t.kind === 'method' && t.name === 'fire' && t.filePath === 'weapon.gd')).toBe(true);
  });

  it('resolves Class.new() as instantiation', () => {
    const create = node('player.gd', 'create', 'method')!;
    const targets = cg.getOutgoingEdgesFrom([create.id], ['instantiates']).map((e) => cg.getNode(e.target)!);
    expect(targets.some((t) => t.kind === 'class' && t.name === 'Player' && t.filePath === 'player.gd')).toBe(true);
  });

  it('resolves a string extends path and an inner class extends to the base class', () => {
    const child = node('actors/child.gd', 'child', 'class')!;
    const inner = node('actors/child.gd', 'Inner', 'class')!;
    const base = node('actors/base.gd', 'Base', 'class')!;
    expect(child).toBeDefined();
    expect(inner).toBeDefined();
    expect(base).toBeDefined();

    const childExtends = cg.getOutgoingEdgesFrom([child.id], ['extends']).map((e) => cg.getNode(e.target)!);
    expect(childExtends.some((t) => t.kind === 'class' && t.name === 'Base' && t.filePath === 'actors/base.gd')).toBe(true);
    const innerExtends = cg.getOutgoingEdgesFrom([inner.id], ['extends']).map((e) => cg.getNode(e.target)!);
    expect(innerExtends.some((t) => t.kind === 'class' && t.name === 'Base' && t.filePath === 'actors/base.gd')).toBe(true);

    // A call to the inherited method resolves through the extends edge's pass.
    const run = node('actors/child.gd', 'run', 'method')!;
    const calls = cg.getOutgoingEdgesFrom([run.id], ['calls']).map((e) => cg.getNode(e.target)!);
    expect(calls.some((t) => t.kind === 'method' && t.name === 'ping' && t.filePath === 'actors/base.gd')).toBe(true);
  });
});
