'use strict';
(function(root){
function compare(models,policy,assumptions){
 const {annualPassengers,occupancy,years,discountRate}=assumptions||{},f=policy?.fleet,c=policy?.cost,price=policy?.price;
 const bounded=(n,lo,hi)=>typeof n==='number'&&Number.isFinite(n)&&n>=lo&&n<=hi;
 if(!Number.isSafeInteger(annualPassengers)||!bounded(annualPassengers,1,10000000)||!bounded(occupancy,.1,1)||![5,8,10].includes(years)||!bounded(discountRate,0,1)||!bounded(price,0,10000)||!bounded(f?.operatingDays,1,366)||!bounded(f?.tripsPerVehiclePerDay,1,8)||!bounded(f?.averageDistanceKm,.01,2000)||!['laborPerVehicleYear','tollPerVehicleKm','stationFeePerVehicleYear','variableCostPerUnit','fixedAnnualCost'].every(k=>bounded(c?.[k],0,1e9)))throw Error('投资测算假设无效');
 const round=n=>Math.round(n*100)/100;
 const rows=['diesel','gasoline','electric'].map(id=>{
  const m=models?.[id],electric=id==='electric',rate=electric?m?.energyKwhPerKm:m?.litresPer100Km/100,unit=electric?m?.pricePerKwh:m?.pricePerLitre;
  if(!Number.isSafeInteger(m?.seats)||!bounded(m.seats,1,100)||!bounded(m.purchaseWan,.01,1e6)||!bounded(m.lifeYears,years,100)||!bounded(m.maintenanceAnnualYuan,0,1e9)||!bounded(m.insuranceAnnualYuan,0,1e9)||!bounded(rate,0,100)||!bounded(unit,0,1000))throw Error('车型参数缺失或使用寿命不足：'+id);
  const vehicleCapacity=Math.floor(m.seats*f.tripsPerVehiclePerDay*f.operatingDays*occupancy);
  if(!Number.isSafeInteger(vehicleCapacity)||vehicleCapacity<1)throw Error('单车年度可承运量不足1人次：'+id);
  const vehicles=Math.ceil(annualPassengers/vehicleCapacity),km=vehicles*f.tripsPerVehiclePerDay*f.operatingDays*f.averageDistanceKm;
  const initial=vehicles*m.purchaseWan,energy=km*rate*unit/10000,revenue=annualPassengers*price/10000;
  const other=(vehicles*(c.laborPerVehicleYear+m.maintenanceAnnualYuan+m.insuranceAnnualYuan+c.stationFeePerVehicleYear)+km*c.tollPerVehicleKm+annualPassengers*c.variableCostPerUnit+c.fixedAnnualCost)/10000;
  const cash=revenue-energy-other;
  // Conventional cash flows, zero terminal proceeds; no multiple-root IRR ambiguity.
  const value=r=>-initial+Array.from({length:years},(_,i)=>cash/(1+r)**(i+1)).reduce((a,b)=>a+b,0);
  let irrPct=null;
  if(cash>0){let lo=-.999999,hi=1;while(value(hi)>0&&hi<1024)hi*=2;if(value(lo)>=0&&value(hi)<=0){for(let i=0;i<90;i++){const mid=(lo+hi)/2;if(value(mid)>0)lo=mid;else hi=mid;}irrPct=round((lo+hi)*50);}}
  return {id,vehicles,annualCapacity:vehicles*vehicleCapacity,annualKm:round(km),initialInvestmentWan:round(initial),annualRevenueWan:round(revenue),annualEnergyWan:round(energy),annualOtherCostWan:round(other),annualNetCashWan:round(cash),npvWan:round(value(discountRate)),irrPct,paybackYears:cash>0&&initial/cash<=years?round(initial/cash):null};
 });
 return {source:'frozen teaching parameters + user assumptions; not posted',annualPassengers,occupancy,years,discountRate,price,rows};
}
 const api={compare};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.DayunFastbusInvestment=api;
})(globalThis);
