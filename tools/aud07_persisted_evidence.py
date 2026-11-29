"""Read-only checks on disposable actual server snapshots. No credentials emitted."""
import pathlib,json
from decimal import Decimal
def saved_bytes(directory):
    return (pathlib.Path(directory)/'aud07-season.json').read_bytes()
def verify_ledger(directory,prefix,period):
    state=json.loads(saved_bytes(directory))['state']
    ledger=state['transactions']['ledger'];journals=ledger['journals'];ids=[j['id'] for j in journals]
    assert len(ids)==len(set(ids)) and set(ids)==set(ledger['journalIds'])
    matched=[j for j in journals if j['id'].startswith(prefix) and j['periodId']==period]
    assert matched,(prefix,period)
    for j in journals:
        assert len(j['entries'])>=2
        debit=credit=Decimal(0)
        for e in j['entries']:
            amount=Decimal(str(e['amount']))
            assert e['teamId'] and e['account'] and amount.is_finite() and amount>0
            assert e['side'] in ('debit','credit')
            if e['side']=='debit':debit+=amount
            else:credit+=amount
        assert abs(debit-credit)<=Decimal('0.01'),j['id']
    assert all(r['financialCloseAudit']['status']=='reconciled' and r['statements']['reconciliation']['ok'] for r in state['league']['history'][-1]['rows'])
    assert state['transactions']['settlementHistory'][-1]['periodId']==period
    assert state['transactions']['cumulativeBook']['through']==state['league']['period']
    return {'period':period,'operationJournals':len(matched),'allJournals':len(journals),'uniqueIds':True,'balanced':True,'cumulativeThrough':state['transactions']['cumulativeBook']['through']}
