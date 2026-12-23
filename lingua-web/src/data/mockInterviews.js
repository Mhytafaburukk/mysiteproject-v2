// src/data/mockInterviews.js - Technical Mock Interviewer Modes & Prompts

export const INTERVIEW_MODES = [
  {
    id: 'mode-5',
    title: 'Mode 5: Full Remote Simulation',
    fullName: 'Mode 5: Full Remote ML Engineer Mock Interview',
    icon: 'briefcase',
    badge: 'Flagship $25/hr',
    color: '#10b981',
    description: 'Complete 360° interview: Live coding, ML system design, behavioral STAR questions, and production debugging.',
    initialMessage: "Hello! Welcome to the remote Machine Learning Engineer interview. I will be your lead technical interviewer today. Let's start with a brief introduction: Tell me about a machine learning project you recently deployed to production and the biggest engineering bottleneck you solved.",
  },
  {
    id: 'mode-1',
    title: 'Mode 1: Computer Vision & Edge AI',
    fullName: 'Mode 1: Computer Vision & Edge AI',
    icon: 'eye',
    badge: 'Vision & Edge',
    color: '#06b6d4',
    description: 'YOLO, TensorRT quantization, latency benchmarks, edge hardware optimization (Jetson/ONNX), and image pipelines.',
    initialMessage: "Welcome to the Computer Vision & Edge AI round. Suppose you need to deploy an object detection model on an edge device (like Nvidia Jetson Orin) achieving under 20ms inference latency at FP16 or INT8. Walk me through your model selection, quantization strategy, and pipeline architecture.",
  },
  {
    id: 'mode-2',
    title: 'Mode 2: GenAI & Multi-Agents',
    fullName: 'Mode 2: Generative AI, Audio & Multi-Agent Systems',
    icon: 'cpu',
    badge: 'LLMs & Agents',
    color: '#8b5cf6',
    description: 'RAG architecture, vector search, LangChain/LlamaIndex, audio streaming (Whisper/TTS), and autonomous agent loops.',
    initialMessage: "Hi there! In this session we will dive into Generative AI and Autonomous Agent architectures. How would you design a low-latency voice-to-voice RAG assistant that retrieves documentation, performs real-time audio synthesis, and prevents hallucinations?",
  },
  {
    id: 'mode-3',
    title: 'Mode 3: System Design & MLOps',
    fullName: 'Mode 3: ML System Design & MLOps',
    icon: 'server',
    badge: 'Scale & Infra',
    color: '#f59e0b',
    description: 'Feature stores, model monitoring, concept drift detection, CI/CD for models, and horizontal scaling under 10k QPS.',
    initialMessage: "Welcome. Let's design a real-time recommendation feed for 10 million active users with dynamic re-ranking. How do you structure candidate generation, feature retrieval, model serving, and feature store caching with low latency?",
  },
  {
    id: 'mode-4',
    title: 'Mode 4: Behavioral & STAR Method',
    fullName: 'Mode 4: Behavioral & STAR Method Practice',
    icon: 'user-check',
    badge: 'STAR Practice',
    color: '#ec4899',
    description: 'Conflict resolution, tight deadline leadership, trade-offs, remote work communication, and stakeholder management.',
    initialMessage: "Hello! Communication and structured thinking are vital for high-performing remote teams. Using the STAR framework (Situation, Task, Action, Result), tell me about a time when a critical model or deployment failed right before a major release.",
  },
];

export const MOCK_EVALUATION_TEMPLATE = {
  technicalScore: 88,
  englishScore: 92,
  strengths: [
    "Clear architectural clarity and modular design explanation.",
    "Used exact ML terminology: quantization, latency trade-offs, vector similarity.",
    "Concise and professional business English tone."
  ],
  improvements: [
    "Mention specific monitoring metrics (P99 latency, GPU utilization).",
    "Elaborate more on failure handling and rollback mechanisms."
  ],
  recommendation: "Strong Hire for Senior / Mid-level Remote Machine Learning Engineer."
};

