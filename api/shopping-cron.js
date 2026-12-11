/* Vercel Cron: daily Prej, Thursday/Sunday ShelfAtlas. */
const {timingSafeEqual}=require("node:crypto");
const {runScheduled}=require("./shopping.js");
function authorized(header,secret){
 if(!secret||secret.length<32)return false;
 const a=Buffer.from(String(header||"")),b=Buffer.from("Bearer "+secret);
 return a.length===b.length&&timingSafeEqual(a,b);
}
module.exports=async function handler(req,res){
 res.setHeader("Cache-Control","private, no-store");
 res.setHeader("X-Content-Type-Options","nosniff");
 if(req.method!=="GET")return res.status(405).json({error:"Method not allowed"});
 if(!authorized(req.headers.authorization,process.env.CRON_SECRET))return res.status(401).json({error:"Unauthorized"});
 try{
  const result=await runScheduled(process.env.CRON_SECRET);
  console.log("SHOPPING_CRON",JSON.stringify(result));
  return res.status(200).json(result);
 }catch(e){console.error("SHOPPING_CRON failed");return res.status(503).json({error:"Scheduled refresh failed"});}
};
module.exports.authorized=authorized;
