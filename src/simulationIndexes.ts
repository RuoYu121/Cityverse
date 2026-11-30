import type {Car} from './simulation';

type Membership={lane?:string;approach?:number;junction?:number;reservation?:string};
const EMPTY:readonly Car[]=[];

export class SimulationIndexes{
 private readonly lanes=new Map<string,Car[]>();
 private readonly approaches=new Map<number,Car[]>();
 private readonly junctions=new Map<number,Car[]>();
 private readonly reservations=new Map<string,Car[]>();
 private readonly memberships=new Map<Car,Membership>();
 private readonly order=new Map<Car,number>();
 private nextOrder=0;

 constructor(cars:readonly Car[]){for(const car of cars)this.add(car);}

 onLane(key:string):readonly Car[]{return this.lanes.get(key)??EMPTY;}
 approaching(node:number):readonly Car[]{return this.approaches.get(node)??EMPTY;}
 atJunction(node:number):readonly Car[]{return this.junctions.get(node)??EMPTY;}
 reserved(key:string):readonly Car[]{return this.reservations.get(key)??EMPTY;}

 add(car:Car){
  this.order.set(car,this.nextOrder++);
  this.attach(car);
 }
 relocate(car:Car){this.detach(car);this.attach(car);}
 remove(car:Car){this.detach(car);this.order.delete(car);}

 private attach(car:Car){
  if(car.crossing){
   const {node,outKey}=car.crossing;
   this.insert(this.junctions,node,car);
   if(outKey!==null)this.insert(this.reservations,outKey,car);
   this.memberships.set(car,{junction:node,reservation:outKey??undefined});
   return;
  }
  const approach=car.path[car.leg+1],lane=`${car.path[car.leg]}-${approach}`;
  this.insert(this.lanes,lane,car);
  this.insert(this.approaches,approach,car);
  this.memberships.set(car,{lane,approach});
 }

 private detach(car:Car){
  const member=this.memberships.get(car);
  if(!member)return;
  this.detachFrom(this.lanes,member.lane,car);
  this.detachFrom(this.approaches,member.approach,car);
  this.detachFrom(this.junctions,member.junction,car);
  this.detachFrom(this.reservations,member.reservation,car);
  this.memberships.delete(car);
 }

 private insert<Key>(collection:Map<Key,Car[]>,key:Key,car:Car){
  const cars=collection.get(key);
  if(!cars){collection.set(key,[car]);return;}
  const order=this.order.get(car)!;
  if(this.order.get(cars[cars.length-1])!<order){cars.push(car);return;}
  const index=cars.findIndex(other=>this.order.get(other)!>order);
  cars.splice(index<0?cars.length:index,0,car);
 }

 private detachFrom<Key>(collection:Map<Key,Car[]>,key:Key|undefined,car:Car){
  if(key===undefined)return;
  const cars=collection.get(key);
  if(!cars)return;
  const index=cars.indexOf(car);
  if(index>=0)cars.splice(index,1);
  if(!cars.length)collection.delete(key);
 }
}
