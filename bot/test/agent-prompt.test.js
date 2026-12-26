/**
 * Teste pentru promptul de instalare MCP dat de bot la /agent new (i18n).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { t } from '../src/i18n/index.js';

test('agent_prompt interpolatează cheia și URL-ul în ambele limbi', () => {
  for (const lang of ['en', 'ro']) {
    const out = t(lang, 'agent_prompt', {
      key: 'tb_live_TESTKEY',
      url: 'https://example.test/mcp',
    });
    assert.ok(out.includes('tb_live_TESTKEY'), `${lang}: cheia lipsește`);
    assert.ok(out.includes('https://example.test/mcp'), `${lang}: URL-ul lipsește`);
  }
});

test('agent_prompt conține instrucțiunea de verificare/întrebare (EN + RO)', () => {
  const en = t('en', 'agent_prompt');
  assert.match(en, /already configured/i);
  assert.match(en, /Ask me what I want/i);
  const ro = t('ro', 'agent_prompt');
  assert.match(ro, /deja configurat/i);
  assert.match(ro, /ntreab.*ce vreau/i);
});

test('agent_prompt_intro există și e non-gol în ambele limbi', () => {
  assert.ok(t('en', 'agent_prompt_intro').length > 0);
  assert.ok(t('ro', 'agent_prompt_intro').length > 0);
});