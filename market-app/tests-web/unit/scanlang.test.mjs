// src/scanlang.js (28 Dec 2026): the scanner looks a number up in one language, and the card found decides the rest.
import test from 'node:test';
import assert from 'node:assert/strict';
import { inLang, langOf, numbersIn, otherLang } from '../../src/scanlang.js';

const en = { k: 't:1', num: 'OP10-011' }, jp = { k: 'j:OP10-011', num: 'OP10-011', jp: true, en: 't:1', eg: 0 };
const par = { k: 'j:OP10-011_p2', num: 'OP10-011', jp: true, en: 't:2', eg: 2 }, only = { k: 'j:P-999', num: 'P-999', jp: true, en: null, eg: 0 };
const mineJp = { k: 'u:1', num: 'op10-011', mine: true, lang: 'JP' }, mineEn = { k: 'u:2', num: 'OP10-011', mine: true, lang: 'EN' };
const EN = new Map([['OP10-011', [en, mineJp, mineEn]]]), JP = new Map([['OP10-011', [jp, par]], ['P-999', [only]]]);

test('English looks up exactly what it did before; Japanese only Japanese cards and your own Japanese ones', () => {
  assert.equal(numbersIn('EN', EN, JP, [mineJp]), EN);
  assert.equal(numbersIn('JP', EN, JP, [mineEn]), JP);
  const m = numbersIn('JP', EN, JP, [mineJp, mineEn]);
  assert.deepEqual(m.get('OP10-011').map(x => x.k), ['j:OP10-011', 'j:OP10-011_p2', 'u:1']);
  assert.equal(JP.get('OP10-011').length, 2);                 // the shared list isn't changed
});
test('the language comes from the card', () => {
  assert.deepEqual([en, jp, mineJp, mineEn].map(langOf), ['EN', 'JP', 'JP', 'EN']);
  assert.equal(otherLang('JP'), 'EN');
});
test('swapping language only between sure twins', () => {
  const jpOf = x => (x.k === 't:1' ? jp : null), card = k => (k === 't:1' ? en : { k });
  assert.equal(inLang(en, 'JP', jpOf, card), jp);
  assert.equal(inLang(jp, 'EN', jpOf, card), en);
  assert.equal(inLang(par, 'EN', jpOf, card), par);            // paired by price order only: left alone
  assert.equal(inLang(only, 'EN', jpOf, card), only);
  assert.equal(inLang(mineEn, 'JP', jpOf, card), mineEn);
});
