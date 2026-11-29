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


def reject_native(page,directory,member,host,body):
    """Actual same-origin browser fetch, not a UI click or a Python HTTP bridge."""
    before=saved_bytes(directory)
    def post(key,payload):
        return page.evaluate("""async ({key,payload})=>{
          const r=await fetch('/api/action',{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify(payload)});
          const j=await r.json();return {status:r.status,code:j.code};
        }""",{'key':key,'payload':payload})
    assert post(member,body)=={'status':403,'code':'FORBIDDEN'}
    assert saved_bytes(directory)==before,'unauthorized browser request mutated saved state'
    assert post(host,{**body,'expectedPeriod':-1})=={'status':409,'code':'CONFLICT'}
    assert saved_bytes(directory)==before,'stale browser request mutated saved state'
    return {'unauthorized':403,'staleQuarter':409,'persistedBytesUnchanged':True}

def verify_detail(directory,prefix,period,kind):
    """Check specific teaching-scenario account directions and amounts in the persisted main ledger."""
    state=json.loads(saved_bytes(directory))['state']
    matched=[j for j in state['transactions']['ledger']['journals'] if j['id'].startswith(prefix) and j['periodId']==period]
    assert matched,(kind,prefix)
    totals={}
    for j in matched:
        by_team={}
        for e in j['entries']:
            amount=Decimal(str(e['amount']))
            key=(e['teamId'],e['account'],e['side'])
            totals[key]=totals.get(key,Decimal(0))+amount
            by_team[e['teamId']]=by_team.get(e['teamId'],Decimal(0))+(amount if e['side']=='debit' else -amount)
        assert all(abs(v)<=Decimal('0.01') for v in by_team.values()),(kind,j['id'],by_team)
    checked=[]
    def check(team,account,side,amount=None):
        n=totals.get((team,account,side),Decimal(0))
        assert (n>0 if amount is None else n==Decimal(str(amount))),(kind,team,account,side,n,amount)
        checked.append({'team':team,'account':account,'side':side,'amountWan':str(n)})
    def pair(team,debit,credit,amount):
        check(team,debit,'debit',amount);check(team,credit,'credit',amount)
    if kind=='customer_service':
        pair('T1','AccountsReceivable','ContractServiceRevenue',9)
    elif kind=='vehicle_lease':
        pair('T1','LeaseReceivable','LeaseIncome',10);pair('T2','LeaseExpense','LeasePayable',10)
        pair('T1','Cash','LeaseDepositLiability',5);pair('T2','LeaseDepositReceivable','Cash',5)
    elif kind in ('vehicle_sale','acquireAsset'):
        pair('T2','FixedAssets','Cash',40)
        check('T1','Cash','debit',40);check('T1','FixedAssets','credit')
    elif kind=='route_right_transfer':
        pair('T2','RouteRightAsset','Cash',10);pair('T1','Cash','AssetDisposalGain',10)
    elif kind in ('equity_transfer','transferShares','acquireShares'):
        pair('T2','EquityInvestment','Cash',20)
        check('T1','Cash','debit',20);check('T1','EquityInvestment','credit',10)
        check('T1','InvestmentDisposalGain','credit',10)
    elif kind=='joint_operation':
        for account,side,other,other_side in [
            ('MarketRevenueReallocation','debit','JointOperationRevenueShare','credit'),
            ('OperatingCostReallocation','credit','JointOperationDirectCost','debit')]:
            x=totals.get(('T1',account,side),Decimal(0));y=totals.get(('T2',other,other_side),Decimal(0))
            assert x==y,(kind,account,x,y)
            if x:check('T1',account,side,x);check('T2',other,other_side,y)
        assert checked,'joint allocation fixture must produce nonzero reallocation'
        assert not any(k[1]=='ContractServiceRevenue' for k in totals)
    elif kind in ('capitalIncrease','rescue'):
        amount=100 if kind=='capitalIncrease' else 500
        pair('T1','Cash','PaidInCapital',amount);pair('T2' if kind=='capitalIncrease' else 'RESCUE_FUND','EquityInvestment','Cash',amount)
    elif kind in ('debtRestructure','repay','convert','haircut'):
        amount={'debtRestructure':100,'repay':50,'convert':100,'haircut':1000}[kind]
        debtor={'convert':'PaidInCapital','haircut':'RestructuringGain'}.get(kind,'Cash')
        creditor={'convert':'EquityInvestment','haircut':'DebtImpairmentLoss'}.get(kind,'Cash')
        pair('T1','LoanPayable',debtor,amount);pair('BANK',creditor,'LoanReceivable',amount)
    elif kind=='liquidateCompany':
        assert any(j.get('source')=='liquidation-main-ledger' for j in matched)
        check('T1','FixedAssets','credit');check('T1','Cash','debit')
        assert totals.get(('T1','LiquidationClaimsClearing','debit'),Decimal(0))==totals.get(('T1','LiquidationClaimsClearing','credit'),Decimal(0))
        check('T1','LiquidationClaimsClearing','debit')
    else:raise AssertionError('unknown scenario '+kind)
    return {'perEntityJournalBalanced':True,'accountChecks':checked}
