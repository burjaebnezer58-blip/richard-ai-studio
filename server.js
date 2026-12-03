import express from "express";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import multer from "multer";
import { fileURLToPath } from "url";
import { GoogleGenAI, Modality } from "@google/genai";
import Stripe from "stripe";
import PptxGenJS from "pptxgenjs";
import PDFDocument from "pdfkit";
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from "docx";
import ExcelJS from "exceljs";
import { WebSocketServer } from "ws";

const __dirname=path.dirname(fileURLToPath(import.meta.url));
const app=express();
app.use(express.json({limit:"25mb"}));
app.use(express.urlencoded({extended:true}));
app.use(express.static(path.join(__dirname,"public")));
const ai=new GoogleGenAI({apiKey:process.env.GEMINI_API_KEY});
const stripe=process.env.STRIPE_SECRET_KEY?new Stripe(process.env.STRIPE_SECRET_KEY):null;
const DOWNLOADS=path.join(__dirname,"downloads"),UPLOADS=path.join(__dirname,"uploads");
[DOWNLOADS,UPLOADS].forEach(d=>fs.mkdirSync(d,{recursive:true}));
const upload=multer({dest:UPLOADS,limits:{fileSize:20*1024*1024}});
const users=new Map(),plans={free:{monthlyLimit:3},pro:{monthlyLimit:Infinity},premium:{monthlyLimit:Infinity}};
const getUser=e=>{if(!users.has(e))users.set(e,{email:e,plan:"free",usage:0});return users.get(e)};
const canGenerate=u=>u.plan!=="free"||u.usage<plans.free.monthlyLimit;

app.get("/",(req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));
app.get("/voice.html",(req,res)=>res.sendFile(path.join(__dirname,"public","voice.html")));
app.get("/chat.html",(req,res)=>res.sendFile(path.join(__dirname,"public","chat.html")));
app.get("/health",(req,res)=>res.json({status:"ok"}));
app.post("/api/auth",(req,res)=>{const email=(req.body.email||"").toLowerCase().trim();if(!email.includes("@"))return res.status(400).json({error:"Enter a valid email."});const u=getUser(email);res.json({user:{email:u.email,plan:u.plan,usage:u.usage,limit:plans[u.plan].monthlyLimit}})});
app.get("/api/plans",(req,res)=>res.json({plans:[{id:"free",name:"Free",price:0,features:["3 generations per month","5 basic voice messages per day","AI chat","Upload text, PDF, and image files"]},{id:"pro",name:"Pro",price:199,features:["Unlimited generators","100 voice messages per day","AI chat with files","PDF, Word, Excel, PPT downloads","Flash-card images","Ebooks"]},{id:"premium",name:"Premium",price:499,features:["Everything in Pro","Unlimited basic voice chat","Premium Live Voice Tutor","AI video generation","Priority support"]}]}));

app.post("/api/create-checkout",async(req,res)=>{try{
if(!stripe)return res.status(500).json({error:"Stripe is not configured."});
const {email,plan}=req.body,priceId=plan==="premium"?process.env.STRIPE_PRICE_PREMIUM:process.env.STRIPE_PRICE_PRO;
if(!priceId)return res.status(400).json({error:"Stripe Price ID missing."});
const origin=req.headers.origin||process.env.APP_URL||"https://richard-ai-studio.onrender.com";
const s=await stripe.checkout.sessions.create({mode:"subscription",customer_email:email,line_items:[{price:priceId,quantity:1}],success_url:`${origin}/?upgrade=success&email=${encodeURIComponent(email)}`,cancel_url:`${origin}/?upgrade=cancelled`});
res.json({checkoutUrl:s.url});}catch(e){console.error(e);res.status(500).json({error:"Could not start Stripe checkout."});}});

app.post("/api/phonepe-checkout",async(req,res)=>{try{
const {email,plan}=req.body,merchantId=process.env.PHONEPE_MERCHANT_ID,saltKey=process.env.PHONEPE_SALT_KEY,saltIndex=process.env.PHONEPE_SALT_INDEX||"1";
if(!merchantId||!saltKey)return res.status(500).json({error:"PhonePe is not configured."});
const amount=plan==="premium"?49900:19900,mtid=`RAS-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
const payload={merchantId,merchantTransactionId:mtid,merchantUserId:email,amount,callbackUrl:`${process.env.APP_URL||"https://richard-ai-studio.onrender.com"}/api/phonepe-callback`,mobileNumber:req.body.phone||"",paymentInstrument:{type:"PAY_PAGE"}};
const payloadString=JSON.stringify(payload),endpoint="/pg/v1/pay";
const checksum=crypto.createHash("sha256").update(payloadString+endpoint+saltKey).digest("hex")+"###"+saltIndex;
const r=await fetch(`https://api.phonepe.com/apis/hermes${endpoint}`,{method:"POST",headers:{"Content-Type":"application/json","X-VERIFY":checksum},body:JSON.stringify({request:Buffer.from(payloadString).toString("base64")})});
const data=await r.json(),url=data?.data?.instrumentResponse?.redirectInfo?.url;
if(!url)return res.status(500).json({error:"PhonePe did not return a payment page.",details:data});
res.json({checkoutUrl:url});}catch(e){console.error(e);res.status(500).json({error:"Could not start PhonePe payment."});}});

app.post("/api/phonepe-callback",express.raw({type:"*/*"}),(req,res)=>res.json({received:true}));
app.post("/api/stripe-webhook",express.raw({type:"application/json"}),(req,res)=>{try{
const event=stripe.webhooks.constructEvent(req.body,req.headers["stripe-signature"],process.env.STRIPE_WEBHOOK_SECRET);
if(event.type==="checkout.session.completed"){const s=event.data.object,email=(s.customer_details?.email||s.customer_email||"").toLowerCase();if(email){const u=getUser(email);u.plan="pro";u.usage=0;}}
res.json({received:true});}catch(e){console.error(e);res.status(400).json({error:"Invalid Stripe webhook signature."});}});

const generators={
"lesson-plan":d=>`Create a complete detailed lesson plan for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}; Duration: ${d.duration}; Language level: ${d.language}; Student needs: ${d.needs}. Include objectives, materials, warm-up, presentation, guided practice, independent practice, differentiation, assessment, closure, homework, and teacher reflection.`,
"dlp":d=>`Create a complete Daily Lesson Plan (DLP) for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}; Duration: ${d.duration}. Include Objectives, Subject Matter, Procedure, Assessment, Assignment, and Remarks.`,
"slides":d=>`Create a 10-15 slide PowerPoint outline for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. For each slide use:\nSLIDE [number]\nTitle:\nBullets:\nSpeaker notes:\nImage prompt:`,
"notes":d=>`Create simple student notes for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. Include key vocabulary, explanations, examples, summary, and fill-in-the-blank practice.`,
"flashcards":d=>`Create 12 educational flash cards for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. For each card use:\nCARD [number]\nFront:\nBack:\nImage prompt:`,
"rubric":d=>`Create a detailed four-level rubric for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}; Task: ${d.task||"Classroom assessment"}. Use Excellent, Good, Developing, Needs Improvement. Include criteria, points, and student-friendly descriptions.`,
"question-paper":d=>`Create a 10-20 question assessment for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. Include multiple choice, true/false, matching, fill-in-the-blank, short answer, and one extended-response question. Include an answer key and marking guide.`,
"esl-activities":d=>`Create five ESL/classroom activities for Topic: ${d.topic}; Grade: ${d.grade}; Language level: ${d.language}. Include warm-up, vocabulary, speaking, reading/writing, and a game. Include instructions and answer keys.`,
"esl-games":d=>`Create ${d.count||10} engaging ESL games and classroom activities for:\nTopic: ${d.topic}\nGrade: ${d.grade}\nEnglish level: ${d.language}\nClass size: ${d.classSize}\nLesson length: ${d.duration}\nStudent needs: ${d.needs}\nRequested activity types: ${d.task||"vocabulary, speaking, listening, reading, writing, grammar, and classroom games"}\n\nFor EACH activity include:\n\nACTIVITY [number]\nTitle:\nType:\nObjective:\nMaterials:\nTime:\nClass arrangement:\nTeacher instructions:\nStudent instructions:\nExample:\nDifferentiation:\nAssessment:\nAnswer key:\nPrintable worksheet:\n\nMake the activities fun, interactive, age-appropriate, inclusive, and suitable for mixed abilities. Include bingo, matching, memory, board game, role-play, Find Someone Who, spelling race, guessing game, story-ordering, and gap-fill activities where appropriate. Use simple language. Do not copy copyrighted material.`,
"ebook":d=>`Create a complete original educational ebook. Title: ${d.title}; Subject: ${d.subject}; Topic: ${d.topic}; Audience: ${d.audience}; Reading level: ${d.level}; Chapters: ${d.chapters}. Include introduction, all chapters, conclusion, glossary, practice questions, and answer key. Use headings, examples, and simple language. Do not copy copyrighted text.`,
"excel-sheet":d=>`Create an educational Excel workbook plan for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}.\n\nReturn:\n\nSHEET 1: ${d.topic}\nColumn headers: Item, Description, Example, Notes\nProvide 15-25 rows.\n\nSHEET 2: Practice\nColumn headers: Question, Option A, Option B, Option C, Option D, Correct Answer, Explanation\nProvide 10-20 rows.\n\nSHEET 3: Vocabulary\nColumn headers: Word, Meaning, Example Sentence, Image Prompt\nProvide 15-25 rows.`,
"worksheet":d=>`Create a printable worksheet for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. Include name/date fields, instructions, 10-20 questions, and an answer key.`,
"quiz":d=>`Create a 10-question multiple-choice quiz for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. Include four options, correct answers, and explanations.`,
"reading":d=>`Create an original reading passage and comprehension activities for Topic: ${d.topic}; Grade: ${d.grade}; Language level: ${d.language}. Include vocabulary, 8-12 questions, discussion questions, and an answer key.`,
"story":d=>`Create an original, age-appropriate educational story for Topic: ${d.topic}; Grade: ${d.grade}. Include title, beginning, middle, end, moral, vocabulary, and 5 comprehension questions.`,
"game":d=>`Create a classroom game for Topic: ${d.topic}; Grade: ${d.grade}. Include objective, materials, rules, teacher instructions, student instructions, examples, and assessment ideas.`,
"project":d=>`Create a classroom project for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. Include objective, materials, steps, timeline, presentation ideas, rubric, and extension activity.`,
"parent-letter":d=>`Create a professional parent letter about Topic: ${d.topic} for Grade: ${d.grade}.`
};

app.post("/api/generate",async(req,res)=>{try{
const user=getUser((req.body.email||"").toLowerCase());
if(!canGenerate(user))return res.status(402).json({error:"Free plan limit reached. Please upgrade.",upgrade:true});
const generator=generators[req.body.type];if(!generator)return res.status(400).json({error:"Unknown generator."});
const r=await ai.models.generateContent({model:model: "gemini-3.5-flash-lite",,contents:generator(req.body)});
const text=r.text??"";if(user.plan==="free")user.usage++;
res.json({result:text,usage:user.usage,limit:plans[user.plan].monthlyLimit});}catch(e){console.error(e);res.status(500).json({error:"AI generation failed."});}});

const CHAT_SYSTEM="You are Richard AI Studio, a helpful AI teaching assistant for teachers. Answer clearly and helpfully. You can discuss lesson planning, classroom management, assessments, ESL activities, games, subjects, and educational resources. When a file is provided, analyze it accurately and answer questions about it. Do not invent facts that are not supported by an uploaded file.";
app.post("/api/chat",upload.array("files",5),async(req,res)=>{try{
const email=(req.body.email||"").toLowerCase().trim();if(!email.includes("@"))return res.status(400).json({error:"Sign in first."});
const message=(req.body.message||"").toString().slice(0,4000).trim(),files=req.files||[];
if(!message&&!files.length)return res.status(400).json({error:"Type a message or upload a file."});
const user=getUser(email);if(!canGenerate(user))return res.status(402).json({error:"Free plan limit reached. Please upgrade.",upgrade:true});
const history=(Array.isArray(req.body.history)?req.body.history:[]).slice(-12).map(h=>({role:h.role==="ai"?"model":"user",parts:[{text:String(h.text||"").slice(0,4000)}]}));
const parts=[];if(message)parts.push({text:message});
for(const f of files){const mime=f.mimetype||"application/octet-stream";
if(mime.startsWith("image/")||mime==="application/pdf"||mime.startsWith("text/")||mime==="application/json"||mime==="text/csv"){parts.push({inlineData:{mimeType:mime,data:fs.readFileSync(f.path).toString("base64")}})}
else{parts.push({text:`The user uploaded "${f.originalname}" (${mime}). This file type cannot be read directly in this version. Ask the user to paste important text or upload a PDF/image/text file.`})}}
const r=await ai.models.generateContent({model:"model: "gemini-3.5-flash-lite",",contents:[...history,{role:"user",parts}],config:{systemInstruction:CHAT_SYSTEM}});
const reply=r.text??"";if(user.plan==="free")user.usage++;
files.forEach(f=>{try{fs.unlinkSync(f.path)}catch{}});
res.json({reply,usage:user.usage,limit:plans[user.plan].monthlyLimit});}catch(e){console.error(e);(req.files||[]).forEach(f=>{try{fs.unlinkSync(f.path)}catch{}});res.status(500).json({error:"AI chat failed."});}});

app.post("/api/generate-docx",async(req,res)=>{try{
const user=getUser((req.body.email||"").toLowerCase());if(user.plan==="free")return res.status(402).json({error:"Word download requires Pro or Premium.",upgrade:true});
const {title,content}=req.body;if(!content)return res.status(400).json({error:"No content provided."});
const paragraphs=[new Paragraph({text:title||"Document",heading:HeadingLevel.HEADING_1})];
content.split("\n").forEach(line=>paragraphs.push(new Paragraph({children:[new TextRun(line||"")]})));
const doc=new Document({sections:[{children:paragraphs}]}),name=`document-${Date.now()}.docx`,buffer=await Packer.toBuffer(doc);
fs.writeFileSync(path.join(DOWNLOADS,name),buffer);res.json({downloadUrl:`/downloads/${name}`});}catch(e){console.error(e);res.status(500).json({error:"Could not create Word document."});}});

app.post("/api/generate-xlsx",async(req,res)=>{try{
const user=getUser((req.body.email||"").toLowerCase());if(user.plan==="free")return res.status(402).json({error:"Excel download requires Pro or Premium.",upgrade:true});
const {title,content}=req.body;if(!content)return res.status(400).json({error:"No content provided."});
const workbook=new ExcelJS.Workbook(),sheet=workbook.addWorksheet((title||"Sheet").slice(0,30));
content.split("\n").map(l=>l.trim()).filter(Boolean).forEach(line=>{
if(/^SHEET\s*\d+/i.test(line)){sheet.name=line.replace(/^SHEET\s*\d+[:\s]*/i,"").slice(0,28)||"Sheet";sheet.addRow([]);return;}
sheet.addRow(line.split(/\s*[|,]\s*/).filter(Boolean).map(c=>c.replace(/^[-*\d.\s]+/,"")));});
if(sheet.rowCount===1){sheet.addRow(["Content"]);sheet.addRow([content.slice(0,3000)]);}
const name=`spreadsheet-${Date.now()}.xlsx`;await workbook.xlsx.writeFile(path.join(DOWNLOADS,name));res.json({downloadUrl:`/downloads/${name}`});}catch(e){console.error(e);res.status(500).json({error:"Could not create Excel file."});}});

app.post("/api/generate-ppt",async(req,res)=>{try{
const user=getUser((req.body.email||"").toLowerCase());if(user.plan==="free")return res.status(402).json({error:"PPT download requires Pro or Premium.",upgrade:true});
const {title,slides}=req.body;if(!slides?.length)return res.status(400).json({error:"No slides provided."});
const pptx=new PptxGenJS(),cover=pptx.addSlide();cover.addText(title||"Presentation",{x:.5,y:2,w:9,h:1.5,fontSize:32,bold:true,color:"1E3A8A"});
slides.forEach((s,i)=>{const slide=pptx.addSlide();slide.addText(s.title||`Slide ${i+1}`,{x:.5,y:.4,w:9,h:.8,fontSize:24,bold:true,color:"1E3A8A"});
const bullets=(s.bullets||"").split("\n").map(x=>x.replace(/^[-*\d.\s]+/,"")).filter(Boolean);
slide.addText(bullets.length?bullets.map(t=>({text:t,options:{bullet:true}})):"Content",{x:.7,y:1.4,w:8.6,h:4,fontSize:18});if(s.notes)slide.addNotes(s.notes);});
const name=`slides-${Date.now()}.pptx`;await pptx.writeFile({fileName:path.join(DOWNLOADS,name)});res.json({downloadUrl:`/downloads/${name}`});}catch(e){console.error(e);res.status(500).json({error:"Could not create PPT."});}});

function makePdf(title,content,name){return new Promise((resolve,reject)=>{const file=path.join(DOWNLOADS,name),doc=new PDFDocument({margin:50,size:"A4"});doc.pipe(fs.createWriteStream(file));doc.fontSize(22).fillColor("#1E3A8A").text(title||"Document",{align:"center"});doc.moveDown();doc.fontSize(11).fillColor("#111827").text(content,{lineGap:3});doc.end();doc.on("end",resolve);doc.on("error",reject);});}
app.post("/api/generate-pdf",async(req,res)=>{try{
const user=getUser((req.body.email||"").toLowerCase());if(user.plan==="free")return res.status(402).json({error:"PDF download requires Pro or Premium.",upgrade:true});
const {title,content}=req.body;if(!content)return res.status(400).json({error:"No content provided."});
const name=`document-${Date.now()}.pdf`;await makePdf(title,content,name);res.json({downloadUrl:`/downloads/${name}`});}catch(e){console.error(e);res.status(500).json({error:"Could not create PDF."});}});

app.post("/api/generate-flashcard-images",async(req,res)=>{try{
const user=getUser((req.body.email||"").toLowerCase());if(user.plan==="free")return res.status(402).json({error:"Flash-card images require Pro or Premium.",upgrade:true});
const {flashcards}=req.body;if(!flashcards?.length)return res.status(400).json({error:"No flashcards provided."});
const images=[];for(let i=0;i<Math.min(flashcards.length,12);i++){const c=flashcards[i];
const r=await ai.models.generateContent({model:"gemini-2.5-flash-image",contents:`Create a clear, child-friendly educational illustration for a flashcard. Subject matter: ${c.front}. Meaning/context: ${c.back}. Style: simple, colorful, accurate, uncluttered. No text, watermark, or logos.`,config:{responseModalities:["TEXT","IMAGE"]}});
const parts=r.candidates?.[0]?.content?.parts||[],img=parts.find(p=>p.inlineData?.data);
images.push({index:i,front:c.front,imageUrl:img?`data:${img.inlineData.mimeType};base64,${img.inlineData.data}`:null});}
res.json({images});}catch(e){console.error(e);res.status(500).json({error:"Image generation failed."});}});

app.post("/api/generate-video",async(req,res)=>{try{
const user=getUser((req.body.email||"").toLowerCase());if(user.plan!=="premium")return res.status(402).json({error:"AI video generation requires Premium.",upgrade:true});
const {prompt}=req.body;if(!prompt||prompt.trim().length<10)return res.status(400).json({error:"Enter a detailed video prompt."});
let op=await ai.models.generateVideos({model:"veo-3.1-generate-preview",prompt:prompt.trim()});
while(!op.done){await new Promise(r=>setTimeout(r,10000));op=await ai.operations.getVideosOperation({operation:op});}
const video=op.response?.generatedVideos?.[0];if(!video?.video?.uri)return res.status(500).json({error:"Video generation did not return a downloadable video."});
const sep=video.video.uri.includes("?")?"&":"?";res.json({videoUrl:`${video.video.uri}${sep}key=${process.env.GEMINI_API_KEY}`,message:"Video generated successfully."});}catch(e){console.error(e);res.status(500).json({error:"Video generation failed."});}});

const VOICE_SYSTEM="You are Richard AI Studio's friendly voice tutor for teachers. Give clear, short, spoken-style answers about lesson planning, ESL activities, games, assessments, and classroom ideas. Offer to generate full materials in the Generators page when helpful.";
const voiceLimits={free:5,pro:100,premium:Infinity},voiceUsage=new Map();
function voiceAllowed(user){const key=`${user.email}:${new Date().toISOString().slice(0,10)}`,used=voiceUsage.get(key)||0,limit=voiceLimits[user.plan]??5;if(used>=limit)return false;voiceUsage.set(key,used+1);return true}
app.post("/api/voice-chat",async(req,res)=>{try{
const email=(req.body.email||"").toLowerCase().trim();if(!email.includes("@"))return res.status(400).json({error:"Sign in first."});
const message=(req.body.message||"").toString().slice(0,2000).trim();if(!message)return res.status(400).json({error:"No message received."});
const user=getUser(email);if(!voiceAllowed(user))return res.status(402).json({error:"Daily voice chat limit reached. Please upgrade.",upgrade:true});
const history=(Array.isArray(req.body.history)?req.body.history:[]).slice(-10).map(h=>({role:h.role==="ai"?"model":"user",parts:[{text:String(h.text||"").slice(0,2000)}]}));
const r=await ai.models.generateContent({model:"gemini-2.5-flash",contents:[...history,{role:"user",parts:[{text:message}]}],config:{systemInstruction:VOICE_SYSTEM}});
res.json({reply:r.text??""});}catch(e){console.error(e);res.status(500).json({error:"Voice chat failed."});}});

const server=app.listen(process.env.PORT||10000,"0.0.0.0",()=>console.log(`Richard AI Studio running on port ${process.env.PORT||10000}`));
const wss=new WebSocketServer({server,path:"/live"});
wss.on("connection",ws=>{let session=null;const send=o=>{if(ws.readyState===1)ws.send(JSON.stringify(o))};
ws.on("message",async raw=>{let msg;try{msg=JSON.parse(raw.toString())}catch{return}
try{if(msg.type==="start"){const email=(msg.email||"").toLowerCase().trim(),user=getUser(email);
if(!email.includes("@")||user.plan!=="premium"){send({type:"error",error:"Live voice chat requires Premium.",upgrade:true});return ws.close()}
session=await ai.live.connect({model:process.env.LIVE_MODEL||"gemini-3.8-live",config:{responseModalities:[Modality.AUDIO],systemInstruction:VOICE_SYSTEM},callbacks:{
onopen:()=>send({type:"ready"}),onmessage:m=>{const sc=m.serverContent;if(sc?.interrupted)send({type:"interrupted"});
for(const p of sc?.modelTurn?.parts||[]){if(p.inlineData?.data)send({type:"audio",data:p.inlineData.data})}
if(sc?.turnComplete)send({type:"turnComplete"})},onerror:e=>send({type:"error",error:e.message||"Live session error."}),onclose:()=>send({type:"closed"})}});
}else if(msg.type==="audio"&&session){session.sendRealtimeInput({audio:{data:msg.data,mimeType:"audio/pcm;rate=16000"}})}
else if(msg.type==="text"&&session){session.sendRealtimeInput({text:String(msg.text||"").slice(0,2000)})}}catch(e){console.error(e);send({type:"error",error:"Could not start live voice session."})}});
ws.on("close",()=>{try{session?.close()}catch{}})});
app.use("/downloads",express.static(DOWNLOADS));
