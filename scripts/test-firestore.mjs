// This script only contacts the loopback emulators.
import {initializeApp} from "firebase/app";
import {getAuth,connectAuthEmulator,createUserWithEmailAndPassword} from "firebase/auth";
import {setLogLevel,getFirestore,connectFirestoreEmulator,doc,setDoc,updateDoc,getDoc,serverTimestamp,terminate} from "firebase/firestore";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
setLogLevel("silent");
const app=initializeApp({apiKey:"demo-only",projectId:"demo-aquaflow"});
const db=getFirestore(app),auth=getAuth(app);
connectAuthEmulator(auth,"http://127.0.0.1:9099",{disableWarnings:true});
connectFirestoreEmulator(db,"127.0.0.1",8080);
const create=async()=>{
  const email=randomUUID()+"@example.test";
  return (await createUserWithEmailAndPassword(auth,email,randomUUID())).user;
};
const denied=promise=>assert.rejects(promise, e=>e.code==="permission-denied");
const stamp={createdAt:serverTimestamp(),updatedAt:serverTimestamp()};
const record=()=>doc(db,'orders','AQ-'+randomUUID().replaceAll('-','').slice(0,12));
try {
  const user=await create();
  const ref=doc(db,"users",user.uid);
  const profile={email:user.email,name:"Security test",address:"",phone:"",...stamp};
  await denied(setDoc(ref,{...profile,role:"admin"}));
  await setDoc(ref,{...profile,role:"customer"});
  await denied(updateDoc(ref,{role:"dealer",updatedAt:serverTimestamp()}));
  const order={...stamp,userId:user.uid,kind:"Retail",paymentStatus:"due",customer:profile.name,status:"New",pin:null,address:"Local only",items:[{productId:"pur-1",quantity:1}]};
  await denied(setDoc(record(),{...order,paymentStatus:"captured"}));
  await denied(setDoc(record(),{...order,amount:1}));
  await denied(setDoc(record(),{...order,kind:"Dealer"}));
  await denied(setDoc(record(),{...order,items:[{productId:"pur-99",quantity:1}]}));
  const own=record();
  await setDoc(own,order);
  await denied(updateDoc(own,{status:"Delivered",updatedAt:serverTimestamp()}));
  await setDoc(record(),{...order,items:Array(12).fill(order.items[0])});
  await denied(setDoc(record(),{...order,items:Array(13).fill(order.items[0])}));
  const response = await fetch("http://127.0.0.1:8080/v1/projects/demo-aquaflow/databases/(default)/documents/users/"+user.uid+"?updateMask.fieldPaths=role",{
    method:"PATCH",headers:{"Content-Type":"application/json",Authorization:"Bearer owner"},
    body:JSON.stringify({fields:{role:{stringValue:"dealer"}}})
  });
  assert(response.ok);
  const bulk={...order, kind:"Dealer",items:Array(12).fill({productId:"acc-8",quantity:100})};
  await setDoc(record(),bulk);
  await denied(setDoc(record(),{...bulk,items:[{productId:"acc-1",quantity:3}]}));
  await create();
  await denied(getDoc(own));
  await denied(getDoc(ref));
  await denied(setDoc(record(),order));
  console.log("Firestore rules passed. Isolated roles, prices, status, ownership and cart limits.");
} finally {await terminate(db);await auth.signOut();}
