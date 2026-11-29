import argparse, hashlib, json, sys
from pathlib import Path
parser=argparse.ArgumentParser(description='Apply RC4.2.0-17I mixed-fuel engine patch')
parser.add_argument('--root',required=True,help='directory containing engine.js')
args=parser.parse_args()
p=Path(args.root)/'engine.js'
if not p.is_file(): raise SystemExit(f'engine.js not found: {p}')
s=p.read_text(encoding='utf-8')
before_hash=hashlib.sha256(s.encode('utf-8')).hexdigest()
markers=['mixed-fuel-v1','gasolineFleetShare','function energyBreakdown','gasolineVehiclePrice','function fleetSeatCapacity','gasolineSeats']
if all(m in s for m in markers):
    print(json.dumps({'mode':'already-applied','file':str(p),'sha256':before_hash},ensure_ascii=False,indent=2));sys.exit(0)
if any(m in s for m in markers): raise SystemExit('PARTIAL_PATCH_DETECTED: mixed-fuel markers found without complete patch; inspect source manually')
changes=[]
def rep(old,new,label,count=1):
    global s
    n=s.count(old)
    if n!=count:
        raise SystemExit(f'{label}: expected {count} anchors, found {n}; abort')
    s=s.replace(old,new)
    changes.append(label)

rep("['days','运营天数',320,200,365,1],['litresPer100Km','百公里油耗（升）',28,15,45,.1],['dieselYuanPerLitre','柴油价格（元/升）',7.5,4,15,.1],",
    "['days','运营天数',320,200,365,1],['litresPer100Km','柴油车型百公里油耗（升）',28,15,45,.1],['dieselYuanPerLitre','柴油价格（元/升）',7.5,4,15,.1],['gasolineLitresPer100Km','汽油车型百公里油耗（升）',20,8,45,.1],['gasolineYuanPerLitre','汽油价格（元/升）',8.5,4,20,.1],['gasolineFleetShare','燃油车中汽油车型占比',.10,0,1,.01],['dieselSeats','柴油车型核定座位数',39,15,100,1],['gasolineSeats','汽油考斯特核定座位数',23,8,60,1],['electricSeats','纯电车型核定座位数',39,15,100,1],['gasolineVehiclePrice','汽油车型购置价（万元，教学默认值）',65,20,150,1],",
    'parameter fields')
rep("const P=normalizeParameters(input);const module={exports:{}};",
    "const P=normalizeParameters(input);function averageFuelVehiclePrice(p){const diesel=p?.dieselPrice??P.dieselPrice,gasoline=p?.gasolineVehiclePrice??P.gasolineVehiclePrice,share=p?.gasolineFleetShare??P.gasolineFleetShare;return diesel*(1-share)+gasoline*share;}const module={exports:{}};",
    'average combustion vehicle price helper')
rep("asset:100*P.dieselPrice,fleet:100",
    "asset:100*averageFuelVehiclePrice(),fleet:100",
    'initial fleet asset value')
rep("const ASSET_PROFILE=Object.freeze({id:'fleet-capital-v2',dieselPrice:P.dieselPrice,electricPrice:85,",
    "const ASSET_PROFILE=Object.freeze({id:'fleet-capital-v3-mixed-fuel',dieselPrice:P.dieselPrice,gasolineVehiclePrice:P.gasolineVehiclePrice,gasolineFleetShare:P.gasolineFleetShare,gasolineLitresPer100Km:P.gasolineLitresPer100Km,gasolineYuanPerLitre:P.gasolineYuanPerLitre,electricPrice:85,",
    'asset profile mixed fuel fields')
rep("function fleetDepreciation(t,capex,fleet,p=ASSET_PROFILE){const book=Math.max(0,t.asset+capex),residual=fleet*p.dieselPrice*p.residualRate;return Math.min(Math.max(0,book-residual),(t.fleet*p.dieselPrice+capex*.5)*(1-p.residualRate)/p.lifeYears)}",
    "function fleetDepreciation(t,capex,fleet,p=ASSET_PROFILE){const unitPrice=averageFuelVehiclePrice(p),book=Math.max(0,t.asset+capex),residual=fleet*unitPrice*p.residualRate;return Math.min(Math.max(0,book-residual),(t.fleet*unitPrice+capex*.5)*(1-p.residualRate)/p.lifeYears)}",
    'fleet depreciation weighted vehicle price')
rep("const gross=Math.max(t.asset,t.fleet*p.dieselPrice),floor=Math.min(t.asset,gross*p.residualRate),annual=(gross-floor)/p.lifeYears;",
    "const unitPrice=averageFuelVehiclePrice(p),gross=Math.max(t.asset,t.fleet*unitPrice),floor=Math.min(t.asset,gross*p.residualRate),annual=(gross-floor)/p.lifeYears;",
    'opening fleet lots weighted vehicle price')
rep("function purchaseCost(d){return (d.buy-evBuy(d))*P.dieselPrice+evBuy(d)*(EV_PROFILE.price+EV_PROFILE.charger);}",
    "function purchaseCost(d){return (d.buy-evBuy(d))*averageFuelVehiclePrice()+evBuy(d)*(EV_PROFILE.price+EV_PROFILE.charger);}",
    'purchase cost weighted vehicle price')
rep("function energyFor(t,d,j,buses,trips,km,weight,event){const factor=(1-t.digital*(calibrated(t)?.003:.002)-(t.capabilities||[0,0,0])[0]*(calibrated(t)?.0018:.001)),ev=evOn(d,j);if(!ev)return weight*buses*trips*km*P.days*(calibrated(t)?COST_PROFILE.litresPer100Km*COST_PROFILE.dieselYuanPerLitre/100:2.1)/10000*E[event][2]*factor;return weight*trips*km*P.days/10000*factor*((buses-ev)*COST_PROFILE.litresPer100Km*COST_PROFILE.dieselYuanPerLitre/100*E[event][2]+ev*EV_PROFILE.kwhPerKm*EV_PROFILE.electricity);}",
    "function fleetSeatCapacity(t,d,j,buses){const ev=Math.min(buses,evOn(d,j)),combustion=Math.max(0,buses-ev),gasolineShare=COST_PROFILE.gasolineFleetShare;return combustion*((1-gasolineShare)*COST_PROFILE.dieselSeats+gasolineShare*COST_PROFILE.gasolineSeats)+ev*COST_PROFILE.electricSeats;}\nfunction energyBreakdown(t,d,j,buses,trips,km,weight,event){const factor=(1-t.digital*(calibrated(t)?.003:.002)-(t.capabilities||[0,0,0])[0]*(calibrated(t)?.0018:.001)),ev=evOn(d,j),combustion=Math.max(0,buses-ev),gasolineShare=COST_PROFILE.gasolineFleetShare,dieselBuses=combustion*(1-gasolineShare)*weight,gasolineBuses=combustion*gasolineShare*weight,electricBuses=ev*weight,vehicleDays=trips*km*P.days*weight,dieselLitres=vehicleDays*dieselBuses*COST_PROFILE.litresPer100Km/100,gasolineLitres=vehicleDays*gasolineBuses*COST_PROFILE.gasolineLitresPer100Km/100,electricKwh=vehicleDays*ev*EV_PROFILE.kwhPerKm,eventMultiplier=E[event][2],dieselCost=dieselLitres*COST_PROFILE.dieselYuanPerLitre/10000*eventMultiplier*factor,gasolineCost=gasolineLitres*COST_PROFILE.gasolineYuanPerLitre/10000*eventMultiplier*factor,electricityCost=electricKwh*EV_PROFILE.electricity/10000*eventMultiplier*factor;return {dieselBuses,gasolineBuses,electricBuses,dieselLitres,gasolineLitres,totalFuelLitres:dieselLitres+gasolineLitres,electricKwh,dieselCost,gasolineCost,electricityCost,totalCost:dieselCost+gasolineCost+electricityCost};}\nfunction sumEnergyBreakdowns(rows){const keys=['dieselBuses','gasolineBuses','electricBuses','dieselLitres','gasolineLitres','totalFuelLitres','electricKwh','dieselCost','gasolineCost','electricityCost','totalCost'];const out=Object.fromEntries(keys.map(k=>[k,0]));for(const row of rows)for(const k of keys)out[k]+=row?.[k]||0;return out;}\nfunction energyFor(t,d,j,buses,trips,km,weight,event){return energyBreakdown(t,d,j,buses,trips,km,weight,event).totalCost;}",
    'mixed-fuel energy calculation')
rep("function annualFleetLots(t,buy,year,p=ASSET_PROFILE,electric=0){const lots=fleetLots(t,year,p);if(buy-electric)lots.push(newLot(buy-electric,(buy-electric)*p.dieselPrice,year,p.lifeYears,p));",
    "function annualFleetLots(t,buy,year,p=ASSET_PROFILE,electric=0){const lots=fleetLots(t,year,p),fuelUnitPrice=averageFuelVehiclePrice(p);if(buy-electric)lots.push(newLot(buy-electric,(buy-electric)*fuelUnitPrice,year,p.lifeYears,p));",
    'annual purchases weighted vehicle price')
rep("function capitalDetail(t,asset,fleet,opex,rev,p=ASSET_PROFILE,endLots){const book=(t.asset+asset)/2,extra=EV_PROFILE.price+EV_PROFILE.charger-p.dieselPrice,replacement=(Math.max(t.asset,t.fleet*p.dieselPrice+electricCount(t)*extra)+Math.max(asset,fleet*p.dieselPrice+(endLots?electricCount({fleetLots:endLots}):0)*extra))/2,receivables=Math.max(0,rev)*p.receivableDays/365,inventory=Math.max(0,opex)*p.inventoryDays/365,payables=Math.max(0,opex)*p.payableDays/365,cashReserve=Math.max(0,opex)*p.cashReserveDays/365,workingCapital=Math.max(0,receivables+inventory-payables)+cashReserve,leasedCapacity=(t.leaseJournal?.incoming||0)*p.dieselPrice;return {profile:p.id,book,replacement,receivables,inventory,payables,cashReserve,workingCapital,leasedCapacity,financial:Math.max(1,book+workingCapital),economic:Math.max(1,replacement+workingCapital+leasedCapacity)}}",
    "function capitalDetail(t,asset,fleet,opex,rev,p=ASSET_PROFILE,endLots){const unitPrice=averageFuelVehiclePrice(p),book=(t.asset+asset)/2,extra=EV_PROFILE.price+EV_PROFILE.charger-unitPrice,replacement=(Math.max(t.asset,t.fleet*unitPrice+electricCount(t)*extra)+Math.max(asset,fleet*unitPrice+(endLots?electricCount({fleetLots:endLots}):0)*extra))/2,receivables=Math.max(0,rev)*p.receivableDays/365,inventory=Math.max(0,opex)*p.inventoryDays/365,payables=Math.max(0,opex)*p.payableDays/365,cashReserve=Math.max(0,opex)*p.cashReserveDays/365,workingCapital=Math.max(0,receivables+inventory-payables)+cashReserve,leasedCapacity=(t.leaseJournal?.incoming||0)*unitPrice;return {profile:p.id,book,replacement,receivables,inventory,payables,cashReserve,workingCapital,leasedCapacity,financial:Math.max(1,book+workingCapital),economic:Math.max(1,replacement+workingCapital+leasedCapacity)}}",
    'capital detail weighted vehicle price')
rep("function vehicleTCO(kind,km,p=ASSET_PROFILE){if(!['diesel','electric','lease'].includes(kind)||!Number.isFinite(km)||km<0)throw Error('invalid vehicle TCO inputs');const electric=kind==='electric',lease=kind==='lease',price=lease?0:electric?p.electricPrice:p.dieselPrice,energy=km*(electric?p.electricKwhPer100Km*p.electricYuanPerKwh/100:COST_PROFILE.litresPer100Km*COST_PROFILE.dieselYuanPerLitre/100)/10000,maintenance=km*(electric?p.electricMaintenancePerKm:COST_PROFILE.repairPerKm)/10000,annual=energy+maintenance+(lease?p.leaseAnnual:0),residual=price*p.residualRate;let npv=price;for(let y=1;y<=p.lifeYears;y++)npv+=annual/(1+p.discountRate)**y;npv-=residual/(1+p.discountRate)**p.lifeYears;return {kind,price,energy,maintenance,annual,residual,lifeYears:p.lifeYears,npv};}",
    "function vehicleTCO(kind,km,p=ASSET_PROFILE){if(!['diesel','gasoline','electric','lease'].includes(kind)||!Number.isFinite(km)||km<0)throw Error('invalid vehicle TCO inputs');const electric=kind==='electric',gasoline=kind==='gasoline',lease=kind==='lease',price=lease?0:electric?p.electricPrice:gasoline?(p.gasolineVehiclePrice??P.gasolineVehiclePrice):p.dieselPrice,energy=km*(electric?p.electricKwhPer100Km*p.electricYuanPerKwh/100:gasoline?(p.gasolineLitresPer100Km??P.gasolineLitresPer100Km)*(p.gasolineYuanPerLitre??P.gasolineYuanPerLitre)/100:COST_PROFILE.litresPer100Km*COST_PROFILE.dieselYuanPerLitre/100)/10000,maintenance=km*(electric?p.electricMaintenancePerKm:COST_PROFILE.repairPerKm)/10000,annual=energy+maintenance+(lease?p.leaseAnnual:0),residual=price*p.residualRate;let npv=price;for(let y=1;y<=p.lifeYears;y++)npv+=annual/(1+p.discountRate)**y;npv-=residual/(1+p.discountRate)**p.lifeYears;return {kind,price,energy,maintenance,annual,residual,lifeYears:p.lifeYears,npv};}",
    'vehicle TCO gasoline support')
rep("function regionalStart(t,enabled){t.regional=!!enabled;t.cash=enabled?12000:5000;t.asset=(enabled?240:100)*P.dieselPrice;",
    "function regionalStart(t,enabled){t.regional=!!enabled;t.cash=enabled?12000:5000;t.asset=(enabled?240:100)*averageFuelVehiclePrice();",
    'regional start weighted vehicle price')
rep("const COST_PROFILE=Object.freeze({id:'road-cost-v1',days:P.days,litresPer100Km:P.litresPer100Km,dieselYuanPerLitre:P.dieselYuanPerLitre,annualWages:P.annualWages,",
    "const COST_PROFILE=Object.freeze({id:'road-cost-v2-mixed-fuel',days:P.days,litresPer100Km:P.litresPer100Km,dieselYuanPerLitre:P.dieselYuanPerLitre,gasolineLitresPer100Km:P.gasolineLitresPer100Km,gasolineYuanPerLitre:P.gasolineYuanPerLitre,gasolineFleetShare:P.gasolineFleetShare,dieselSeats:P.dieselSeats,gasolineSeats:P.gasolineSeats,electricSeats:P.electricSeats,annualWages:P.annualWages,",
    'cost profile mixed fuel fields')
rep("caps=ts.map(t=>t.d.routes[j].buses*t.d.routes[j].trips*39*P.days/10000)",
    "caps=ts.map(t=>fleetSeatCapacity(t,t.d,j,t.d.routes[j].buses)*t.d.routes[j].trips*P.days/10000)",
    'route market capacity seat mix')
rep("const fc=p.plans.map(d=>fastFleet(d)*(d.fastBusTrips??6)*39*P.days/10000);",
    "const fc=p.plans.map((d,i)=>fleetSeatCapacity(state.teams[i],d,5,fastFleet(d))*(d.fastBusTrips??6)*P.days/10000);",
    'fast bus capacity seat mix')
rep("const rows=state.teams.map(()=>({name:'便民快巴',pass:0,capacity:0,revenue:0,fuelCost:0,allocatedFleetCost:0,contribution:0,marketDemand:0,load:0}));",
    "const rows=state.teams.map(()=>({name:'便民快巴',pass:0,capacity:0,revenue:0,fuelCost:0,dieselLitres:0,gasolineLitres:0,totalFuelLitres:0,electricKwh:0,dieselCost:0,gasolineCost:0,electricityCost:0,allocatedFleetCost:0,contribution:0,marketDemand:0,load:0}));",
    'fast bus energy detail schema')
rep("rows.forEach((r,i)=>{let d=p.plans[i],t=state.teams[i],n=fastFleet(d);r.pass+=sold[i];r.capacity+=caps[i];r.revenue+=sold[i]*(d.fastBusFare??18);r.fuelCost+=energyFor(t,d,5,n,d.fastBusTrips??6,routeKm(5,{corridor:d.fastBusCorridor}),p.weight,p.event);r.allocatedFleetCost+=p.weight*n*(9*(1-t.org*(calibrated(t)?.0025:.0015))+5);r.marketDemand+=demand;});",
    "rows.forEach((r,i)=>{let d=p.plans[i],t=state.teams[i],n=fastFleet(d),energy=energyBreakdown(t,d,5,n,d.fastBusTrips??6,routeKm(5,{corridor:d.fastBusCorridor}),p.weight,p.event);r.pass+=sold[i];r.capacity+=caps[i];r.revenue+=sold[i]*(d.fastBusFare??18);r.fuelCost+=energy.totalCost;r.dieselLitres+=energy.dieselLitres;r.gasolineLitres+=energy.gasolineLitres;r.totalFuelLitres+=energy.totalFuelLitres;r.electricKwh+=energy.electricKwh;r.dieselCost+=energy.dieselCost;r.gasolineCost+=energy.gasolineCost;r.electricityCost+=energy.electricityCost;r.allocatedFleetCost+=p.weight*n*(9*(1-t.org*(calibrated(t)?.0025:.0015))+5);r.marketDemand+=demand;});",
    'fast bus energy breakdown aggregation')
# Joint operation's non-EV branch used a diesel-only duplicate formula.
rep("if(evOn(p.plans[i],c.route))return energyFor(t,p.plans[i],c.route,a.buses,a.trips,routeKm(c.route,a),1,p.event);return a.buses*a.trips*routeKm(c.route,a)*P.days*(calibrated(t)?COST_PROFILE.litresPer100Km*COST_PROFILE.dieselYuanPerLitre/100:2.1)/10000*E[p.event][2]*(1-t.digital*(calibrated(t)?.003:.002)-(t.capabilities||[0,0,0])[0]*(calibrated(t)?.0018:.001))",
    "return energyFor(t,p.plans[i],c.route,a.buses,a.trips,routeKm(c.route,a),1,p.event)",
    'joint operation fuel mix consistency')
# Replace calc route energy function with detailed aggregation.
rep("fareRevenueFor=j=>sum(periods.map(p=>p.weight*p.rows[j].pass[i]*p.plans[i].routes[j].fare)),fuelFor=j=>sum(periods.map(p=>{let a=p.plans[i].routes[j];return energyFor(t,p.plans[i],j,a.buses,a.trips,routeKm(j,a),p.weight,p.event)})),fareRev=",
    "fareRevenueFor=j=>sum(periods.map(p=>p.weight*p.rows[j].pass[i]*p.plans[i].routes[j].fare)),fuelBreakdownFor=j=>sumEnergyBreakdowns(periods.map(p=>{let a=p.plans[i].routes[j];return energyBreakdown(t,p.plans[i],j,a.buses,a.trips,routeKm(j,a),p.weight,p.event)})),fuelFor=j=>fuelBreakdownFor(j).totalCost,fareRev=",
    'calc route-level fuel detail')
rep("fuel=sum(R.map((_,j)=>fuelFor(j)))+fast.rows[i].fuelCost,airportCoordination=",
    "fuelBreakdown=sumEnergyBreakdowns([...R.map((_,j)=>fuelBreakdownFor(j)),fast.rows[i]]),fuel=fuelBreakdown.totalCost,airportCoordination=",
    'calc total fuel breakdown')
rep("revenue=fareRevenueFor(j), fuelCost=fuelFor(j),allocatedFleetCost=",
    "revenue=fareRevenueFor(j),fuelBreakdown=fuelBreakdownFor(j),fuelCost=fuelBreakdown.totalCost,allocatedFleetCost=",
    'route detail fuel breakdown')
rep("revenue,fuelCost,allocatedFleetCost,contribution:revenue-fuelCost-allocatedFleetCost",
    "revenue,fuelCost,fuelBreakdown,allocatedFleetCost,contribution:revenue-fuelCost-allocatedFleetCost",
    'route detail exposes fuel breakdown')
rep("opex,profit,cash,asset,debt,equity,fleet:",
    "opex,fuelBreakdown,profit,cash,asset,debt,equity,fleet:",
    'team result exposes fuel breakdown')
rep("costDetail:{...costDetail,fuel}",
    "costDetail:{...costDetail,fuel,fuelBreakdown}",
    'cost detail exposes fuel breakdown')
rep("r.electricFleet={opening:electricCount(t),purchased:evBuy(d),closing:electricCount(r),retired:electricCount(t)+evBuy(d)-electricCount(r),capex:evBuy(d)*(EV_PROFILE.price+EV_PROFILE.charger),electricityCost,dieselCost:Math.max(0,r.costDetail.fuel-electricityCost),routes};",
    "r.electricFleet={opening:electricCount(t),purchased:evBuy(d),closing:electricCount(r),retired:electricCount(t)+evBuy(d)-electricCount(r),capex:evBuy(d)*(EV_PROFILE.price+EV_PROFILE.charger),electricityCost:r.fuelBreakdown.electricityCost,dieselCost:r.fuelBreakdown.dieselCost,gasolineCost:r.fuelBreakdown.gasolineCost,dieselLitres:r.fuelBreakdown.dieselLitres,gasolineLitres:r.fuelBreakdown.gasolineLitres,routes};",
    'electric fleet energy reconciliation')
# Purchase budgets and opening capital must use the blended combustion-vehicle price.
rep("(ts[r.id].regional?240:100)*P.dieselPrice", "(ts[r.id].regional?240:100)*averageFuelVehiclePrice()", 'initial capital weighted price')
rep("Math.floor(budget/P.dieselPrice)", "Math.floor(budget/averageFuelVehiclePrice())", 'bot purchase budget weighted price', count=1)
rep("Math.floor((budget+d.loan)/P.dieselPrice)", "Math.floor((budget+d.loan)/averageFuelVehiclePrice())", 'bot purchase budget with loan weighted price')
rep("Math.floor(Math.max(0,t.cash-reserve)/P.dieselPrice)", "Math.floor(Math.max(0,t.cash-reserve)/averageFuelVehiclePrice())", 'strategic purchase budget weighted price')
rep("d.loan=Math.min(d.loan,d.buy*P.dieselPrice)", "d.loan=Math.min(d.loan,d.buy*averageFuelVehiclePrice())", 'strategic purchase loan weighted price')
# Corridor choice formulas used diesel-only shortcuts; replace with same engine energy function.
rep("c.km*(calibrated(t)?P.litresPer100Km*P.dieselYuanPerLitre/100:2.1)*(candidate.fastBusTrips??6)*P.days*fastFleet(candidate)/10000",
    "energyFor(t,candidate,5,fastFleet(candidate),candidate.fastBusTrips??6,c.km,1,0)",
    'fastbus corridor fuel-cost consistency')
rep("c.km*(calibrated(t)?P.litresPer100Km*P.dieselYuanPerLitre/100:2.1)*candidate.routes[j].trips*P.days*candidate.routes[j].buses/10000",
    "energyFor(t,candidate,j,candidate.routes[j].buses,candidate.routes[j].trips,c.km,1,0)",
    'route corridor fuel-cost consistency')
rep("evCost+=k*EV_PROFILE.kwhPerKm*EV_PROFILE.electricity/10000*(1-t.digital*.003-(t.capabilities||[0,0,0])[0]*.0018);",
    "evCost+=energyBreakdown(t,p.plans[r.id],j,j===5?fastFleet(p.plans[r.id]):a.buses,a.trips,routeKm(j,a),p.weight,p.event).electricityCost;",
    'electric route energy diagnostic reconciliation')
# Market intelligence reference economics uses the same mixed-fuel cost function.
rep("capacity=trips*39*P.days/10000,revenue=capacity*.65*reference",
    "capacity=fleetSeatCapacity(refTeam,plans,j,1)*trips*P.days/10000,revenue=capacity*.65*reference",
    'market intelligence reference capacity')
rep("energy=vehicleKm*(isCal?COST_PROFILE.litresPer100Km*COST_PROFILE.dieselYuanPerLitre/100:2.1)/10000*(1-20*(isCal?.003:.002)),other=",
    "energy=energyFor(refTeam,plans,j,1,trips,km,1,0),other=",
    'market reference fuel cost consistency')
# Export diagnostics and profile.
rep("module.exports.COST_PROFILE=COST_PROFILE;module.exports.routeCost=routeCost;",
    "module.exports.COST_PROFILE=COST_PROFILE;module.exports.FUEL_PROFILE=Object.freeze({id:'mixed-fuel-v1',dieselFleetShare:1-P.gasolineFleetShare,gasolineFleetShare:P.gasolineFleetShare,dieselLitresPer100Km:P.litresPer100Km,dieselYuanPerLitre:P.dieselYuanPerLitre,gasolineLitresPer100Km:P.gasolineLitresPer100Km,gasolineYuanPerLitre:P.gasolineYuanPerLitre,dieselSeats:P.dieselSeats,gasolineSeats:P.gasolineSeats,electricSeats:P.electricSeats});module.exports.fleetSeatCapacity=fleetSeatCapacity;module.exports.energyBreakdown=energyBreakdown;module.exports.energyFor=energyFor;module.exports.averageFuelVehiclePrice=averageFuelVehiclePrice;module.exports.routeCost=routeCost;",
    'export mixed fuel diagnostics')

p.write_text(s,encoding='utf-8')
after_hash=hashlib.sha256(s.encode('utf-8')).hexdigest()
print(json.dumps({'mode':'applied','file':str(p),'anchors':len(changes),'changes':changes,'beforeSha256':before_hash,'afterSha256':after_hash},ensure_ascii=False,indent=2))
