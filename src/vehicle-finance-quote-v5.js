'use strict';
// Teaching quotation only. Not a lease contract, posting or legal/accounting determination.
const units=x=>{if(!Number.isFinite(x)||x<0||x>1e7)throw Error('invalid quote amount');return Math.round(x*100);};
const wan=x=>x/100;
function quote({priceWan,downPaymentWan,annualRate,quarters}){
 const cost=units(priceWan),down=units(downPaymentWan);if(!cost||down>cost||!Number.isFinite(annualRate)||annualRate<0||annualRate>1||!Number.isInteger(quarters)||quarters<1||quarters>40)throw Error('invalid financing quote');
 const principal=cost-down,base=Math.floor(principal/quarters),remainder=principal%quarters;let balance=principal,interestTotal=0;const schedule=[];
 for(let q=1;q<=quarters;q++){const opening=balance,interest=Math.round(opening*annualRate/4),repayment=base+(q<=remainder?1:0);balance-=repayment;interestTotal+=interest;schedule.push({quarter:q,openingWan:wan(opening),principalWan:wan(repayment),interestWan:wan(interest),paymentWan:wan(repayment+interest),closingWan:wan(balance)});}
 return {source:'teaching-quote-not-posted',assumptions:'equal principal, quarterly rate annual nominal / 4, no residual, fees, tax, or purchase option',purchaseCashWan:wan(cost),initialCashWan:wan(down),initialLiabilityWan:wan(principal),totalInterestWan:wan(interestTotal),totalCashWan:wan(cost+interestTotal),schedule};
}
module.exports={quote};
