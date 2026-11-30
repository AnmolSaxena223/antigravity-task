import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../store';
import { logoutSuccess, updateProfileSuccess } from '../store/authSlice';
import { clearGameSession } from '../store/gameSlice';
import { apiRequest } from '../services/api';
import socketClient from '../services/socket';
import GlassCard from '../components/GlassCard';
import ThemeToggle from '../components/ThemeToggle';
import SoundToggle from '../components/SoundToggle';
import FriendsPanel from '../components/FriendsPanel';
import audioSynth from '../utils/audio';
import {
  Trophy,
  Wallet,
  Play,
  PlusCircle,
  Users,
  History,
  Settings,
  HelpCircle,
  Share2,
  User as UserIcon,
  LogOut,
  Sparkles,
  ShieldCheck,
  Copy
} from 'lucide-react';

interface HomeProps {
  onNavigate: (page: string, data?: any) => void;
}

const Home: React.FC<HomeProps> = ({ onNavigate }) => {
  const dispatch = useDispatch();
  const user = useSelector((state: RootState) => state.auth.user);
  const token = useSelector((state: RootState) => state.auth.token);

  // Friends Panel Visibility
  const [showFriends, setShowFriends] = useState(false);

  // Initialize socket connection & fetch fresh profile on Home load
  useEffect(() => {
    if (token) {
      socketClient.connect(token);
      
      const fetchProfile = async () => {
        const response = await apiRequest('/auth/profile');
        if (response.success && response.user) {
          dispatch(updateProfileSuccess(response.user));
        }
      };
      
      fetchProfile();
    }
  }, [token, dispatch]);

  const handleLogout = async () => {
    audioSynth.playClick();
    await apiRequest('/auth/logout', { method: 'POST' });
    socketClient.disconnect();
    dispatch(clearGameSession());
    dispatch(logoutSuccess());
    onNavigate('login');
  };

  const handleQuickMatch = () => {
    audioSynth.playClick();
    onNavigate('create-room', { mode: 'quick' });
  };

  const handleCreateRoom = () => {
    audioSynth.playClick();
    onNavigate('create-room', { mode: 'private' });
  };

  const handleJoinRoom = () => {
    audioSynth.playClick();
    onNavigate('join-room');
  };

  if (!user) return null;

  // Combined balance representation
  const combinedBalance = user.balance.deposit + user.balance.win + user.balance.bonus;

  return (
    <div className="min-h-screen p-4 sm:p-6 pb-20 relative max-w-4xl mx-auto flex flex-col justify-between">
      
      {/* Decorative Blur Backdrops */}
      <div className="absolute top-[10%] left-[10%] w-72 h-72 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none" />
      <div className="absolute bottom-[20%] right-[10%] w-72 h-72 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />

      {/* Header Block */}
      <header className="flex items-center justify-between gap-4 mb-6">
        {/* User Card */}
        <button
          onClick={() => { audioSynth.playClick(); onNavigate('profile'); }}
          className="flex items-center gap-3 text-left focus:outline-none hover:scale-105 active:scale-95 transition-all duration-300"
        >
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-500 to-violet-500 p-0.5 border border-white/20 shadow-md">
            {/* Visual avatar using generic character */}
            <div className="w-full h-full bg-slate-900 dark:bg-slate-950 rounded-[14px] flex items-center justify-center font-extrabold text-white text-lg">
              {user.avatar.replace('avatar_', '')}
            </div>
          </div>
          <div>
            <h3 className="text-sm font-extrabold tracking-wide dark:text-white truncate max-w-[140px]">
              {user.name}
            </h3>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="text-[9px] bg-indigo-500/20 text-indigo-500 dark:text-indigo-400 font-extrabold px-1.5 py-0.5 rounded-full uppercase">
                ID: {user.friendId || 'FR-000000'}
              </span>
              {user.friendId && (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    audioSynth.playClick();
                    navigator.clipboard.writeText(user.friendId);
                    alert('Friend ID copied to clipboard!');
                  }}
                  className="p-1 rounded bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-all cursor-pointer"
                  title="Copy Friend ID"
                >
                  <Copy size={9} />
                </span>
              )}
            </div>
          </div>
        </button>

        {/* Global togglers */}
        <div className="flex items-center gap-2">
          <SoundToggle />
          <ThemeToggle />
          <button
            onClick={handleLogout}
            className="p-2.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-500 hover:scale-105 active:scale-95 transition-all duration-300 shadow-md"
            title="Sign Out"
          >
            <LogOut size={20} />
          </button>
        </div>
      </header>

      {/* Wallet balance panel */}
      <GlassCard className="p-6 border-white/20 bg-white/10 dark:bg-black/35 shadow-lg relative overflow-hidden mb-6">
        <div className="absolute right-0 bottom-0 top-0 w-1/3 bg-gradient-to-l from-indigo-500/5 to-transparent pointer-events-none" />
        <div className="flex items-center justify-between">
          <div className="space-y-1.5">
            <span className="text-[10px] tracking-widest text-slate-800 dark:text-slate-400 font-bold uppercase flex items-center gap-1.5">
              <Wallet size={12} className="text-indigo-500" />
              TOTAL AVAILABLE BALANCE
            </span>
            <div className="flex items-baseline gap-1">
              <span className="text-3xl font-black text-slate-900 dark:text-white">
                ₹{combinedBalance.toFixed(2)}
              </span>
              <span className="text-xs text-slate-800 dark:text-slate-400 font-bold">INR</span>
            </div>
            {/* Wallet breakdowns */}
            <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-[11px] font-semibold text-slate-800 dark:text-slate-400">
              <span>Dep: <b className="text-slate-900 dark:text-white">₹{user.balance.deposit}</b></span>
              <span>Win: <b className="text-emerald-600 dark:text-emerald-400">₹{user.balance.win}</b></span>
              <span>Bonus: <b className="text-indigo-600 dark:text-indigo-400">₹{user.balance.bonus}</b></span>
            </div>
          </div>
          
          <button
            onClick={() => { audioSynth.playClick(); onNavigate('wallet'); }}
            className="glass-btn glass-btn-primary px-5 py-3 rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-indigo-600/20"
          >
            <Wallet size={16} />
            Manage Funds
          </button>
        </div>
      </GlassCard>

      {/* Main Action Buttons Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        {/* Matchmaking */}
        <button
          onClick={handleQuickMatch}
          className="relative h-28 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-750 hover:from-indigo-500 hover:to-violet-650 text-white font-extrabold shadow-lg shadow-indigo-600/25 border border-white/10 hover:-translate-y-1 hover:shadow-2xl hover:shadow-indigo-500/30 transition-all duration-300 flex flex-col items-center justify-center gap-2 group overflow-hidden active:scale-95"
        >
          <span className="absolute -right-4 -bottom-4 text-white/5 group-hover:scale-125 transition-transform duration-500">
            <Play size={100} />
          </span>
          <div className="p-2.5 rounded-full bg-white/15 backdrop-blur-md">
            <Play size={24} className="fill-current text-white" />
          </div>
          <span className="text-xs tracking-wider uppercase">🎮 Quick Play</span>
        </button>

        {/* Create Private Room */}
        <button
          onClick={handleCreateRoom}
          className="relative h-28 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-650 text-white font-extrabold shadow-lg shadow-emerald-600/25 border border-white/10 hover:-translate-y-1 hover:shadow-2xl hover:shadow-emerald-500/30 transition-all duration-300 flex flex-col items-center justify-center gap-2 group overflow-hidden active:scale-95"
        >
          <span className="absolute -right-4 -bottom-4 text-white/5 group-hover:scale-125 transition-transform duration-500">
            <PlusCircle size={100} />
          </span>
          <div className="p-2.5 rounded-full bg-white/15 backdrop-blur-md">
            <PlusCircle size={24} />
          </div>
          <span className="text-xs tracking-wider uppercase">➕ Host Private Match</span>
        </button>

        {/* Friends Network */}
        <button
          onClick={() => { audioSynth.playClick(); setShowFriends(true); }}
          className="relative h-28 rounded-2xl bg-gradient-to-br from-fuchsia-600 to-pink-700 hover:from-fuchsia-500 hover:to-pink-605 text-white font-extrabold shadow-lg shadow-fuchsia-600/25 border border-white/10 hover:-translate-y-1 hover:shadow-2xl hover:shadow-fuchsia-500/30 transition-all duration-300 flex flex-col items-center justify-center gap-2 group overflow-hidden active:scale-95"
        >
          <span className="absolute -right-4 -bottom-4 text-white/5 group-hover:scale-125 transition-transform duration-500">
            <Users size={100} />
          </span>
          <div className="p-2.5 rounded-full bg-white/15 backdrop-blur-md">
            <Users size={24} />
          </div>
          <span className="text-xs tracking-wider uppercase">👥 Friends</span>
        </button>
      </div>

      {/* Auxiliary Features Navigation Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        
        {/* Enter Code */}
        <button
          onClick={handleJoinRoom}
          className="glass-card glass-card-hover p-4 flex flex-col items-center justify-center gap-2 text-center text-slate-800 dark:text-slate-200"
        >
          <div className="p-2 rounded-xl bg-blue-500/10 text-blue-500 dark:text-blue-400">
            <PlusCircle size={20} />
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wider">🔑 Join Code</span>
        </button>

        {/* Match History */}
        <button
          onClick={() => { audioSynth.playClick(); onNavigate('match-history'); }}
          className="glass-card glass-card-hover p-4 flex flex-col items-center justify-center gap-2 text-center text-slate-800 dark:text-slate-200"
        >
          <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
            <History size={20} />
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wider">📜 Match History</span>
        </button>

        {/* Leaderboard */}
        <button
          onClick={() => { audioSynth.playClick(); onNavigate('leaderboard'); }}
          className="glass-card glass-card-hover p-4 flex flex-col items-center justify-center gap-2 text-center text-slate-800 dark:text-slate-200"
        >
          <div className="p-2 rounded-xl bg-yellow-500/10 text-yellow-600 dark:text-yellow-400">
            <Trophy size={20} />
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wider">🏆 Leaderboard</span>
        </button>

        {/* Referral */}
        <button
          onClick={() => { audioSynth.playClick(); onNavigate('referral'); }}
          className="glass-card glass-card-hover p-4 flex flex-col items-center justify-center gap-2 text-center text-slate-800 dark:text-slate-200"
        >
          <div className="p-2 rounded-xl bg-pink-500/10 text-pink-500 dark:text-pink-400">
            <Share2 size={20} />
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wider">🎁 Referrals</span>
        </button>

      </div>

      {/* Support & Admin link panel */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-4 pt-6 border-t border-slate-500/10">
        <div className="flex items-center gap-4 text-xs font-bold text-slate-700 dark:text-slate-400">
          <button onClick={() => { audioSynth.playClick(); onNavigate('settings'); }} className="hover:text-indigo-500 flex items-center gap-1">
            <Settings size={14} /> Settings
          </button>
          <span>•</span>
          <button onClick={() => { audioSynth.playClick(); onNavigate('support'); }} className="hover:text-indigo-500 flex items-center gap-1">
            <HelpCircle size={14} /> Help Support
          </button>
          <span>•</span>
          <button onClick={() => { audioSynth.playClick(); onNavigate('privacy-policy'); }} className="hover:text-indigo-500">
            Privacy Policy
          </button>
          <span>•</span>
          <button onClick={() => { audioSynth.playClick(); onNavigate('terms-conditions'); }} className="hover:text-indigo-500">
            Terms
          </button>
        </div>

        {/* Quick entry if admin */}
        {user.role === 'admin' && (
          <button
            onClick={() => { audioSynth.playClick(); onNavigate('admin-panel'); }}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-500 dark:text-indigo-400 text-xs font-extrabold hover:bg-indigo-500/25 transition-all duration-300"
          >
            <ShieldCheck size={14} />
            Admin Dashboard
          </button>
        )}
      </div>

      {/* Friends Network Panel Drawer */}
      {showFriends && (
        <FriendsPanel 
          onClose={() => setShowFriends(false)} 
          onNavigate={onNavigate} 
        />
      )}

    </div>
  );
};

export default Home;

key chain 
flower pot
lamps
led lamps
photo frames

Trainee - TAX- National - TAX - GCR - Global Compliance & Reporting - New Delhi












<a href="https://ibb.co/76w4HN3"><img src="https://i.ibb.co/c7GLPXW/Chat-GPT-Image-Feb-7-2026-02-19-40-PM.png" alt="Chat-GPT-Image-Feb-7-2026-02-19-40-PM" border="0"></a>



<a href="https://ibb.co/p6b74j7C"><img src="https://i.ibb.co/TDYfPMfz/Chat-GPT-Image-Feb-8-2026-01-26-48-PM.png" alt="Chat-GPT-Image-Feb-8-2026-01-26-48-PM" border="0"></a>



<a href="https://ibb.co/Lzv0RL6Y"><img src="https://i.ibb.co/BVwf3Xjc/Chat-GPT-Image-Feb-8-2026-03-38-00-PM.png" alt="Chat-GPT-Image-Feb-8-2026-03-38-00-PM" border="0"></a>



mongodb+srv://saxenaanmol2003_db_user:Anpok_some@cluster0.sscwvek.mongodb.net/?appName=Cluster0


the number of floors above F is one more than the number of floors below the one who likes camera


what is machine learnning
what does this work on
llm kya hota hai kaise kaam karta hia
stack, kya hota hai 





Title: AI EngineerLocation: Sector 60, Noida, Uttar Pradesh 201301Experience: min 5+ to 16 YrsDate: 22nd Aug 2026 (Saturday)
AI Engineer (LLM / Generative AI) 
The AI Engineer will design, build, deploy, and operate production-grade Large Language Model (LLM) solutions. This role focuses on engineering rigor—turning LLM capabilities into reliable, scalable, and secure enterprise applications, and continuously improving them based on performance, cost, and user feedback.
Key Responsibilities 
• Design and build LLM-powered applications using proprietary and open-source models.• Implement prompt engineering, Retrieval-Augmented Generation (RAG), tool/function calling, and agent workflows.• Deploy LLM solutions into cloud and enterprise environments with scalability and reliability.• Build inference APIs, microservices, and CI/CD pipelines for AI applications.• Monitor model quality, latency, cost, drift, and hallucinations in production.• Fine-tune and enhance models using parameter-efficient techniques where required.• Optimize inference performance using caching, batching, quantization, and prompt optimization.• Ensure security, privacy, and responsible AI guardrails in all deployments.• Collaborate with product, platform, and engineering teams to deliver enterprise AI solutions.
Required Skills & Experience 
• Strong programming skills in Python; experience with backend APIs.• Hands-on experience with LLM frameworks (LangChain, LlamaIndex, or equivalent).• Experience building RAG pipelines using vector databases.• Knowledge of Docker, Kubernetes, cloud platforms, and CI/CD pipelines.• Familiarity with LLMOps / MLOps tools and monitoring systems.
Experience Level • 5–16 years of overall software or ML engineering experience.
Success Expectations 
• Production-grade LLM solutions running reliably at scale.• Continuous improvement in quality, cost-effectiveness, and user outcomes.• Reusable AI engineering patterns that accelerate enterprise AI adoption.
Requirements added by the job poster• 3+ years of work experience with Python (Programming Language)



Project Role : AI / ML Engineer

Project Role Description : Develops applications and systems that utilize AI tools, Cloud AI services, with proper cloud or on-prem application pipeline with production ready quality. Be able to apply GenAI models as part of the solution. Could also include but not limited to deep learning, neural networks, chatbots, image processing.

Must have skills : Generative AI

Good to have skills : Python (Programming Language), Large Language Models (LLMs)

Minimum 3 Year(s) Of Experience Is Required

Educational Qualification : 15 years full time education

Summary:

As an AI / ML Engineer, you will engage in the development of applications and systems that leverage artificial intelligence tools and cloud AI services. Your typical day will involve designing and implementing production-ready solutions that incorporate generative AI models, deep learning techniques, and neural networks. You will also work on enhancing chatbot functionalities and image processing capabilities, ensuring that the applications meet high-quality standards and are optimized for performance and scalability.

Roles & Responsibilities:

 Expected to perform independently and become an SME.
 Required active participation/contribution in team discussions.
 Contribute in providing solutions to work related problems.
 Collaborate with cross-functional teams to gather requirements and translate them into technical specifications.
 Conduct thorough testing and validation of AI models to ensure accuracy and reliability.


Professional & Technical Skills:

 Must To Have Skills: Proficiency in Generative AI.
Secondary skill (mandatory input) Full Stack Developer - Python / LLM / Gen AI
 Good To Have Skills: Experience with Python (Programming Language), Large Language Models.
 Strong understanding of deep learning frameworks such as TensorFlow or PyTorch.
 Experience in deploying AI models in cloud environments like AWS, Azure, or Google Cloud.
 Familiarity with data preprocessing techniques and data augmentation methods.


Additional Information:

 The candidate should have minimum 3 years of experience in Generative AI.
 This position is based at our Gurugram office.
 A 15 years full time education is required.






About the job
We are seeking a talented and driven GenAI Engineer with 3–6 years of experience to join our dynamic team. In this role, you will leverage your analytical skills, machine learning expertise, and Generative AI capabilities to manage Gen AI pipelines / workflows, extract insights from unstructured datasets, build intelligent AI solutions, and contribute to the development of innovative, scalable systems that enhance our products and services.





About the job
Job Title -  Technical Lead
 Key Skills - Gen AI, Agentic AI, Python, Machine Learning, LLMs, NLP
 Experience - 6 - 14 Years
 Location - Pune, HyderabadWe at Coforge are seeking Technical Lead – Gen AI / Agentic AI with the following skill set:Key Responsibilities
 • Minimum 5+ years of experience in building scalable AI/ML solutions with strong exposure to Python.
 • Responsible for developing new AI-driven product features, enhancements, and driving technical innovations.
 • Design and develop Generative AI and Agentic AI solutions using LLMs and modern AI frameworks.
 • Build intelligent systems leveraging autonomous agents, multi-agent frameworks, and orchestration workflows.
 • Develop and optimize machine learning models and deep learning architectures for real-world use cases.
 • Implement end-to-end pipelines for data ingestion, preprocessing, model training, evaluation, and deployment.
 • Work with LLMs (OpenAI, Llama, etc.), prompt engineering, fine-tuning, and embeddings-based solutions.
 • Design scalable RAG (Retrieval Augmented Generation) architectures for enterprise applications.
 • Develop APIs and microservices to integrate AI models into enterprise platforms.
 • Optimize model performance, latency, and cost for production-grade deployments.
 • Work with cloud platforms (AWS/Azure/GCP) for deploying and managing AI workloads.
 • Collaborate with cross-functional teams including product, engineering, and data teams.
 • Implement observability, monitoring, and continuous improvement of AI systems.
 • Ensure production stability with strong debugging, troubleshooting, and RCA skills.
 • Implement Responsible AI practices including model governance, bias mitigation, and evaluation frameworks.
 • Strong proficiency in Python and ML libraries (NumPy, Pandas, Scikit-learn, TensorFlow, PyTorch).
 • Experience with NLP techniques including text classification, summarization, and semantic search.
 • Hands-on experience with vector databases (FAISS, Pinecone, etc.).
 • Experience with containerization (Docker) and CI/CD for ML pipelines.
 • Superior problem-solving skills and strong debugging capabilities.
 • Flexible and self-driven with a collaborative approach to problem solving.Must Have Skills:
 • Python
 • Machine Learning
 • Generative AI (LLMs)
 • Agentic AI / AI Agents Looking forward to receiving your profile, for more details please reach out to Komal.2@coforge.com or shweta.1.verma@coforge.com





About the job
Job Description – AI/ML Engineer (LLM & AI Agents) Location: Sector-18, Noida (Work from Office) Employment Type: Full-timeExperience: 2–5 Years 
About Kaaliber Kaaliber is building next-generation AI-powered SaaS platforms that leverage Large Language Models (LLMs), intelligent AI agents, workflow automation, and machine learning to solve real-world business challenges. We are looking for an AI/ML Engineer who is passionate about building production-ready AI systems and enjoys working with modern AI technologies. 
Roles & Responsibilities ● Design, develop, and deploy AI agents for real-world business use cases. ● Build and optimize applications using Large Language Models (OpenAI, Claude, Gemini, Llama, Mistral, etc.). ● Develop intelligent AI workflows using frameworks such as LangChain, LangGraph, CrewAI, AutoGen, or similar. ● Design and implement Retrieval-Augmented Generation (RAG) pipelines using vector databases. ● Engineer, evaluate, and optimize prompts for accuracy, performance, and cost. ● Train, fine-tune, and evaluate Machine Learning models for classification, prediction, recommendation, and automation tasks. ● Develop APIs and AI microservices using Python and FastAPI. ● Integrate AI solutions into SaaS products and enterprise applications. ● Work with structured and unstructured datasets to build intelligent automation pipelines. ● Evaluate new AI models, frameworks, and research to continuously improve platform capabilities. ● Collaborate closely with product, engineering, and design teams to build AI-first products. 
Required Skills ● 2–5 years of experience in AI/ML Engineering. ● Strong programming skills in Python. ● Solid understanding of Machine Learning fundamentals and model evaluation. ● Hands-on experience with Large Language Models (LLMs). ● Experience with prompt engineering and AI agent development. ● Knowledge of LangChain, LangGraph, CrewAI, AutoGen, or similar AI orchestration frameworks. ● Experience implementing RAG using vector databases such as Pinecone, ChromaDB, Weaviate, Milvus, or FAISS. ● Experience with FastAPI and REST API development. ● Familiarity with SQL and NoSQL databases. ● Strong understanding of Git and software development best practices. 
Preferred Skills ● Experience with Hugging Face Transformers. ● Knowledge of PyTorch and/or TensorFlow. ● Experience with model fine-tuning, embeddings, and inference optimization. ● Exposure to MCP (Model Context Protocol) and AI tool integration. ● Experience with Docker, Kubernetes, and cloud platforms (AWS, Azure, or GCP). ● Understanding of MLOps, model deployment, monitoring, and versioning. ● Experience building multi-agent AI systems is highly preferred. 
Qualifications ● Bachelor's or Master's degree in Computer Science, Artificial Intelligence, Machine Learning, Data Science, or a related field. ● Equivalent practical experience with strong AI project portfolios is also encouraged. 
What We Offer ● Work on cutting-edge AI products using the latest LLM technologies. ● Opportunity to build production-grade AI agents and intelligent automation platforms. ● Exposure to modern AI frameworks and enterprise-scale AI architectures. ● Collaborative, innovation-driven engineering culture. ● Continuous learning, experimentation, and career growth opportunities. 











About the job
Role Overview
We are hiring an AI Engineer to build, fine-tune, deploy, and scale large language model–based systems. The role focuses on LLM optimization, backend API development, and MLOps, including RAG pipelines, efficient model serving, and automated evaluation. You'll work on taking LLMs from experimentation to production-ready, scalable AI solutions.

ShyftLabs is a growing data product company that was founded in early 2020 and works primarily with Fortune 500 companies. We deliver digital solutions built to help accelerate the growth of businesses in various industries, by focusing on creating value through innovation.

Responsibilities

Design and implement traditional ML and LLM-based systems and applications
Optimize model inference performance and cost efficiency
Fine-tune foundation models for specific use cases and domains
Implement diverse prompt engineering strategies
Build robust backend infrastructure for AI-powered applications
Implement and maintain MLOps pipelines for AI lifecycle management
Design and implement comprehensive traditional ML and LLM monitoring and evaluation systems
Develop automated testing frameworks for model quality and performance tracking




Requirements

Large Language Models (LLMs)
Python
Model Fine-tuning (LoRA, QLoRA)
Inference Optimization
Prompt Engineering
RAG (Retrieval-Augmented Generation)
FastAPI
Flask
RESTful API Design
Vector Databases
AWS
GCP
Azure
Docker
Kubernetes
vLLM
SGLang
TensorRT
MLOps
CI/CD
Airflow
Model Evaluation Frameworks
A/B Testing
PostgreSQL
Redis




Preferred Skills

PyTorch
Transformers
TensorFlow
LangChain
LlamaIndex
LLM-specific Monitoring Tools
Distributed Training
Multi-GPU Setup
Model Compression
Model Distillation
Quantization
High-throughput Systems
Low-latency Systems
LLM Research




Qualifications

4–8 years of relevant experience in LLMs, Backend Engineering, and MLOps
Experience with parameter-efficient fine-tuning methods (LoRA, QLoRA, adapter layers)
Knowledge of quantization, pruning, caching strategies, and serving optimizations
Prompt design, few-shot learning, chain-of-thought prompting, and retrieval-augmented generation (RAG)
Experience with AI evaluation frameworks and metrics for different use cases
Design of automated evaluation pipelines, A/B testing for models, and continuous monitoring systems
Proficiency in Python, with experience in FastAPI, Flask, or similar frameworks
Design and implementation of RESTful APIs and real-time systems
Experience with vector databases and traditional databases
AWS, GCP, or Azure with focus on ML services
Experience with model serving frameworks (vLLM, SGLang, TensorRT)
Docker and Kubernetes for ML workloads
ML model monitoring, performance tracking, and alerting systems
Building automated evaluation pipelines with custom metrics and benchmarks
CI/CD: MLOps pipelines for automated testing, and deployment
Experience with workflow tools like Airflow




Benefits

Competitive salary
Strong insurance package
Extensive learning and development resources




We may use artificial intelligence (AI) tools to support parts of the hiring process, such as reviewing applications, analyzing resumes, or assessing responses and identifying potential inconsistencies or verification signals in application materials based on available information. These tools assist our recruitment team but do not replace human judgment. Final hiring decisions are ultimately made by humans. If you would like more information about how your data is processed, please contact us.





About the job
We are seeking a talented and motivated B.Tech graduate to join our internal tech team. The ideal candidate should have a strong programming foundation and practical understanding of Artificial Intelligence (AI). You will be responsible for developing in-house tools, automation systems, and AI-driven applications that enhance our business processes and innovation capabilities.
Job Title: AI & Software Developer
Experience Required: 5-10 Years

Key Responsibilities: Design, develop, test, and maintain internal software solutions using programming languages such as Python, Java, or C++.
Work closely with the management and tech team to understand internal automation and AI requirements.
Build and deploy in-house AI/ML models for tasks like prediction, classification, optimization, or computer vision.
Maintain documentation of all code, algorithms, and processes.
Collaborate with cross-functional teams to integrate AI tools into existing workflows.
Stay updated with the latest developments in AI, machine learning, and automation.

Required Skills & Qualifications: 
B.Tech in Computer Science, IT, or a related field.
Proficiency in at least one programming language (e.g., Python, Java, C++).
Hands-on experience with AI/ML frameworks such as TensorFlow, PyTorch, or Scikit-learn.
Understanding of algorithms, data structures, and databases.
Ability to work independently on research and development tasks.
Good problem-solving skills and logical thinking.

Desirable: 
Experience in working on personal or academic AI/ML projects.
Familiarity with APIs, cloud platforms (AWS, GCP), or DevOps tools.
Knowledge of data analysis, statistics, or data engineering pipelines.









About the job
We are seeking a highly skilled and passionate AI Engineer to design and build enterprise-grade, production-ready conversational and Agentic AI systems that enhance how users interact with enterprise products, services, insights, and recommendations.
This role goes beyond traditional chatbots. You will architect and deliver multi-agent, tool-augmented GenAI solutions capable of reasoning, planning, contextual retrieval, and action execution across multiple enterprise data sources and platforms. You will work on secure, scalable, and governed GenAI systems, aligned with enterprise architecture and compliance standards, ensuring reliability, explainability, observability, and continuous improvement in real-world production environments

GenAI & Agentic System Development

Design, develop, and deploy production-grade GenAI solutions using advanced LLMs (OpenAI APIs such as GPT- 4.1, GPT-4o, etc.
Implement Retrieval-Augmented Generation (RAG) pipelines using structured and unstructured enterprise data.
Design hybrid search architectures combining Vector DBs and Graph DBs (e.g., Azure AI Search, Neo4j) for semantic, contextual, and relationship-based retrieval.
Build Agentic AI workflows using frameworks such as LangChain, LangGraph, and Haystack, including:
Multi-agent orchestration (planner, retriever, evaluator, executor agents) 
Tool-calling, function execution, and system-to-system automation
Memory management (short-term, long-term, and session-based)

Enterprise Integration & Cloud Engineering

Develop and integrate AI-powered chatbots and agents within the Azure ecosystem, ensuring seamless interoperability with existing platforms and services.
Integrate GenAI solutions with enterprise systems using APIs, event-driven architectures, and message brokers.
Build secure, scalable backend leveraging Azure App Services, Azure Functions, Bot Framework, Azure Cache for Redis, and related services.
Work closely with Cloud, Digital, Data Engineering, and Business teams to drive adoption and real-world impact. 

Production Readiness, MLOps & LLMOps

Implement guardrails for safety, hallucination control, data privacy, and responsible AI 
Ensure enterprise-grade governance, including access control, auditability, and compliance with internal policies
Apply MLOps / LLMOps best practices across the lifecycle:
Model/version management and prompt versioning
CI/CD pipelines for GenAI applications
Automated testing (prompt, retrieval, and regression testing)
Monitoring, logging, and observability for LLM outputs

Performance Optimization & Continuous Improvement

Analyze chatbot and agent performance using quantitative and qualitative metrics (accuracy, latency, adoption, task completion). 
Optimize prompts, retrieval strategies, agent flows, and system performance based on real usage data.
Drive continuous enhancement of user experience through experimentation and feedback loops.

Requirements

Strong understanding of LLMs, transformers, embedding, prompt engineering, and evaluation techniques. 
Experience building end-to-end GenAI/Agentic AI products, including backend services and frontend web apps.
Hands-on experience with LangChain, LangGraph, n8n, Co-pilot for building modular, agent-based systems.
Practical experience designing multi-agent architectures and orchestrating reasoning and action workflows.
Strong experience with Vector Databases and Graph Databases (Azure AI Search, Neo4j, Databricks Vector DB) for hybrid, semantic and relationship-driven search.
Proven experience implementing RAG pipelines with structured and unstructured enterprise data.
Proficiency in Python, SQL, Spark, and familiarity with additional languages (e.g., JavaScript).
Hands-on experience with PyTorch and TensorFlow.
Experience working with high-performance, large-scale ML systems in production environments
Ability to solve complex problems in language understanding, reasoning, and GenAI system design
Experience deploying GenAI solutions on Azure, including:Azure Data Factory (ADF) 
Databricks
Azure AI Search
Databricks Genie
AI Document Intelligence
App Services, Azure Functions, Bot Framework
Azure Cache for Redis



















196810659000768


7678370584

https://www.linkedin.com/jobs/view/4448683195/




https://www.javxxx.me/v8/video/adn-503/
https://hqporn.xxx/japanese-anal-fucks_20419076.html