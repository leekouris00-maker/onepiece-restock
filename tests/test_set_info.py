"""set_info.py: set facts for OneMate's set bounties (13 Dec 2026)."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import set_info  # noqa: E402


def cat():
    cards = [['1', 'g1', f'OP05-{i:03d}', 'x', 'C', 'card'] for i in range(1, 120)]
    cards[0][4] = 'L'; cards[1][4] = 'L'; cards[118][4] = 'SEC'
    cards.append(['2', 'g1', 'OP05-119', 'alt', 'SEC', 'card'])          # alt art: same number
    cards.append(['3', 'g1', 'P-001', 'promo', 'PR', 'card'])            # other prefix
    cards.append(['4', 'g1', '', 'box', '', 'sealed'])
    cards += [['5', 'g2', f'ST01-{i:03d}', 'x', 'C', 'card'] for i in range(1, 18)]
    cards += [['6', 'g3', f'XX{i}', 'x', 'C', 'card'] for i in range(5)]  # bad prefix
    sets = [{'id': 'g1', 'code': 'OP05', 'name': "OP05: Awakening of the New Era", 'date': '2023-12-08', 'kind': 'booster'},
            {'id': 'g2', 'code': 'ST-01', 'name': 'ST-01: Straw Hat Crew', 'date': '2022-12-02', 'kind': 'starter'},
            {'id': 'g3', 'code': 'X', 'name': 'X', 'date': None, 'kind': 'booster'},
            {'id': 'g4', 'code': 'PR', 'name': 'Promos', 'date': None, 'kind': 'promo'}]
    return {'sets': sets, 'cards': cards}


def test_build():
    rows = {r['code']: r for r in set_info.build(cat())}
    assert set(rows) == {'OP05', 'ST01'}
    assert rows['OP05']['size'] == 119 and rows['OP05']['leaders'] == ['OP05-001', 'OP05-002'] and rows['OP05']['secs'] == ['OP05-119']
    assert rows['ST01']['kind'] == 'starter' and rows['ST01']['name'] == 'Straw Hat Crew' and rows['ST01']['released'] == '2022-12-02'


def test_sql_quotes():
    c = cat(); c['sets'][0]['name'] = "Luffy's Set"
    sql = set_info.sql(set_info.build(c))
    assert "'Luffy''s Set'" in sql and 'on conflict (code) do update' in sql


def test_push_without_secrets(capsys, monkeypatch):
    monkeypatch.delenv('SUPABASE_URL', raising=False)
    set_info.push([])
    assert 'skipped' in capsys.readouterr().out


def test_real_catalog_if_present():
    p = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'market_catalog.json')
    if not os.path.exists(p):
        return
    rows = {r['code']: r for r in set_info.build(json.load(open(p, encoding='utf-8')))}
    assert rows['OP05']['size'] == 119 and len(rows['OP05']['leaders']) == 6
