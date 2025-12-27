import React, { useState, useEffect, useRef } from 'react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { AppStep, BrandProfile, AdConcept, LogoPosition, PlanInput, MarketingPlan, PlanDay, CampaignInput, CampaignResult, CampaignPost } from './types';
import { 
    generateAdVisual, 
    generateLogo, 
    generateBusinessNames, 
    generateMarketingPlan,
    generateVideoPrompt,
    generateVideoAd,
    regenerateDayContent,
    generateCampaignPlan,
    downloadAsZip
} from './services/geminiService';

const COLORS = {
  bgGradient: 'from-sky-50 via-blue-100 to-white', 
  bgSolid: '#f0f9ff', 
  card: '#ffffff', 
  text: '#0f172a',
  textSecondary: '#475569', 
  primary: '#0ea5e9',
  secondary: '#6366f1', 
  accent: '#f43f5e', 
  success: '#10b981', 
  border: '#e0f2fe',
};

const InfinityLoader = ({ size = "text-3xl", color = "text-white" }: { size?: string, color?: string }) => (
    <div className={`${size} ${color} animate-pulse font-bold leading-none select-none`} style={{ fontFamily: 'sans-serif' }}>
        ∞
    </div>
);

// --- MODALS ---

const ProgressModal = ({ isOpen, progress, text, subtext, seconds }: { isOpen: boolean; progress: number; text: string; subtext?: string, seconds: number }) => {
    if (!isOpen) return null;
    return (
        <div className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
            <div className="bg-white rounded-3xl p-8 w-full max-w-md text-center shadow-2xl border border-white/20">
                <div className="text-5xl mb-6 animate-bounce">⏳</div>
                <h3 className="text-2xl font-bold text-slate-900 mb-2">{text}</h3>
                <p className="text-slate-500 mb-6">{subtext || "جاري المعالجة..."}</p>
                
                <div className="w-full bg-slate-100 rounded-full h-4 mb-2 overflow-hidden">
                    <div 
                        className="bg-gradient-to-r from-sky-500 to-indigo-600 h-full rounded-full transition-all duration-300" 
                        style={{ width: `${progress}%` }}
                    ></div>
                </div>
                <div className="flex justify-between items-center mt-2 px-2">
                    <div className="text-xs font-bold text-indigo-600 bg-indigo-50 px-2 py-1 rounded-md">المتبقي: {seconds} ثانية</div>
                    <div className="text-xs font-bold text-slate-400">{progress}%</div>
                </div>
            </div>
        </div>
    );
};

const InsufficientFundsModal = ({ isOpen, onClose, onGoToStore }: { isOpen: boolean; onClose: () => void; onGoToStore: () => void }) => {
    if (!isOpen) return null;
    return (
        <div className="fixed inset-0 z-[110] bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm">
            <div className="bg-white rounded-3xl p-8 w-full max-w-sm text-center shadow-2xl animate-fade-in-up">
                <div className="text-5xl mb-4">💰</div>
                <h3 className="text-2xl font-bold text-slate-900 mb-2">رصيدك غير كافي</h3>
                <p className="text-slate-500 mb-6">يرجى شحن رصيدك لإتمام هذه العملية.</p>
                <div className="space-y-3">
                    <button onClick={onGoToStore} className="w-full py-3 bg-gradient-to-r from-emerald-500 to-teal-600 text-white rounded-xl font-bold hover:shadow-lg transition-all">🛒 الذهاب للمتجر</button>
                    <button onClick={onClose} className="w-full py-3 bg-slate-100 text-slate-600 rounded-xl font-bold hover:bg-slate-200">إلغاء</button>
                </div>
            </div>
        </div>
    );
};

const typeTranslations: Record<string, string> = {
  'IMAGE': 'صورة',
  'VIDEO': 'ريلز',
  'CAROUSEL': 'كاروسيل (4 صور)',
  'STORY': 'ستوري',
  'REEL': 'ريلز',
  'REST': 'استراحة',
  'COMMUNITY': 'تفاعل',
  'IDEA': 'فكرة'
};

// PRICING CONSTANTS
const PRICE_IMAGE = 0.5;
const PRICE_VIDEO = 5.0;
const PRICE_CAMPAIGN = 10.0;
// Carousel is 4 images but priced as 2.0 (4 * 0.5) effectively, treated as 1 unit
const PRICE_CAROUSEL = 2.0; 

export default function App() {
  const [step, setStep] = useState<AppStep>(AppStep.API_CHECK); 
  const [balance, setBalance] = useState(0); 

  const [isLoading, setIsLoading] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [loadingText, setLoadingText] = useState("");
  const [remainingSeconds, setRemainingSeconds] = useState(0); // Countdown
  const timerRef = useRef<any>(null);
  const [showFundsModal, setShowFundsModal] = useState(false);

  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [isGeneratingLogo, setIsGeneratingLogo] = useState(false);
  
  // General State
  const [appMode, setAppMode] = useState<'IMAGE' | 'VIDEO'>('IMAGE');
  const [brandProfile, setBrandProfile] = useState<BrandProfile>({
    businessName: '',
    productImage: null,
    logoImage: null,
    description: '',
    niche: '',
    targetAudience: ''
  });

  // Campaign Builder State
  const [campaignInput, setCampaignInput] = useState<CampaignInput>({
      type: 'PRODUCT',
      name: '',
      logo: null,
      description: '',
      productImages: []
  });
  const [campaignResult, setCampaignResult] = useState<CampaignResult>({
      posts: [],
      videoConcept: '',
      videoUrl: null
  });
  const [campaignVideoDesc, setCampaignVideoDesc] = useState('');
  const [generatingCampaignIndex, setGeneratingCampaignIndex] = useState<number | null>(null);

  // Marketing Plan State
  const [planInput, setPlanInput] = useState<PlanInput>({ niche: '', monthlyBudget: 300, goals: [] });
  const [generatedPlan, setGeneratedPlan] = useState<MarketingPlan | null>(null);
  const [selectedPlanDayIndex, setSelectedPlanDayIndex] = useState<number | null>(null); 
  const planResultRef = useRef<HTMLDivElement>(null); 
  const [isRegeneratingDay, setIsRegeneratingDay] = useState<number | null>(null); 
  
  // Plan Execution State (New Image Upload)
  const [planProductImage, setPlanProductImage] = useState<string | null>(null);
  const planProductInputRef = useRef<HTMLInputElement>(null);

  // Visual Generation State
  const [videoPrompt, setVideoPrompt] = useState('');
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string | null>(null);
  const [generatedImages, setGeneratedImages] = useState<string[]>([]); // For Carousel
  const [isVideoGenerating, setIsVideoGenerating] = useState(false);
  const [suggestedNames, setSuggestedNames] = useState<string[]>([]);
  const [isGeneratingNames, setIsGeneratingNames] = useState(false);
  const [logoMode, setLogoMode] = useState<'upload' | 'generate'>('upload');
  const [productGenDescription, setProductGenDescription] = useState('');
  const [selectedConcept, setSelectedConcept] = useState<AdConcept | null>(null);
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [customVisualPrompt, setCustomVisualPrompt] = useState('');
  const [logoPosition, setLogoPosition] = useState<LogoPosition>({ x: 6, y: 4 });
  
  const productInputRef = useRef<HTMLInputElement>(null);
  const singleProductInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const campaignProductInputRef = useRef<HTMLInputElement>(null);
  const campaignLogoInputRef = useRef<HTMLInputElement>(null);

  // --- TIMER HELPERS ---
  const startTimer = (seconds: number) => {
    setRemainingSeconds(seconds);
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
        setRemainingSeconds(prev => {
            if (prev <= 1) {
                return 1; // Stay at 1 sec if waiting
            }
            return prev - 1;
        });
    }, 1000);
  };

  const stopTimer = () => {
    if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopTimer();
  }, []);

  // --- BALANCE HELPER ---
  const checkBalance = (cost: number): boolean => {
      if (balance >= cost) {
          setBalance(prev => Number((prev - cost).toFixed(2)));
          return true;
      } else {
          setShowFundsModal(true);
          return false;
      }
  };

  useEffect(() => {
      const checkKey = async () => {
          if (window.aistudio && window.aistudio.hasSelectedApiKey) {
              const hasKey = await window.aistudio.hasSelectedApiKey();
              if (hasKey) setStep(AppStep.LANDING);
              else setStep(AppStep.API_CHECK);
          } else {
              setStep(AppStep.LANDING); 
          }
      };
      checkKey();
  }, []);

  const handleSelectApiKey = async () => {
      if (window.aistudio && window.aistudio.openSelectKey) {
          await window.aistudio.openSelectKey();
          if (window.aistudio.hasSelectedApiKey) {
              const hasKey = await window.aistudio.hasSelectedApiKey();
              if (hasKey) setStep(AppStep.LANDING);
          }
      } else {
          setStep(AppStep.LANDING);
      }
  };

  // --- LOGIC ---

  const handleCampaignImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (files && files.length > 0) {
          const remainingSlots = 8 - campaignInput.productImages.length;
          const filesToProcess = Array.from(files).slice(0, remainingSlots);
          filesToProcess.forEach(file => {
              const reader = new FileReader();
              reader.onloadend = () => {
                  setCampaignInput(prev => ({ ...prev, productImages: [...prev.productImages, reader.result as string] }));
              };
              reader.readAsDataURL(file as Blob);
          });
      }
  };

  const handleCampaignLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) {
          const reader = new FileReader();
          reader.onloadend = () => {
              setCampaignInput(prev => ({ ...prev, logo: reader.result as string }));
          };
          reader.readAsDataURL(file);
      }
  };
  
  const handleCampaignLogoGenerate = async () => {
      if (!campaignInput.name) { alert("أدخل اسم الشركة/المنتج أولاً"); return; }
      setIsGeneratingLogo(true);
      startTimer(15);
      try {
          const logo = await generateLogo(campaignInput.name, campaignInput.description || "Modern Business");
          setCampaignInput(prev => ({ ...prev, logo: logo }));
      } catch (e) { alert("فشل توليد الشعار"); }
      finally { setIsGeneratingLogo(false); stopTimer(); }
  };

  const handleGenerateCampaign = async () => {
      if (!campaignInput.name || !campaignInput.description) { alert("يرجى تعبئة الاسم والوصف"); return; }
      if (!checkBalance(PRICE_CAMPAIGN)) return;

      setIsLoading(true);
      startTimer(120); // 2 minutes approx for full campaign
      setLoadingProgress(5);
      setLoadingText("جاري إنشاء خطة الحملة والأفكار...");
      setCampaignResult({ posts: [], videoConcept: '', videoUrl: null });

      try {
          // STEP 1: Generate Ideas
          const plan = await generateCampaignPlan(campaignInput);
          setLoadingProgress(25);
          setLoadingText("تم إنشاء الأفكار، جاري تصميم الصور (قد يستغرق وقتاً)...");

          setCampaignVideoDesc(plan.videoConcept);
          const initialPosts: CampaignPost[] = plan.posts.map(p => ({
              headline: p.headline,
              body: p.body,
              visualPrompt: p.visualPrompt,
              imageUrl: '' 
          }));
          setCampaignResult({ posts: initialPosts, videoConcept: plan.videoConcept, videoUrl: null });
          
          // STEP 2: Generate Images Sequentially
          const finalPosts: CampaignPost[] = [...initialPosts];
          const uploadedImages = campaignInput.productImages.length > 0 ? campaignInput.productImages : [null]; 
          
          for (let i = 0; i < 8; i++) {
              setLoadingProgress(25 + Math.round(((i + 1) / 8) * 75));
              setLoadingText(`جاري تصميم المنشور ${i + 1} من 8...`);
              
              const idea = plan.posts[i];
              // Ensure we fallback to null if index out of bounds, but loop properly
              const productSource = campaignInput.type === 'PRODUCT' ? uploadedImages[i % uploadedImages.length] : null;

              const concept: AdConcept = {
                  id: `camp_${i}`,
                  headline: idea.headline,
                  primaryText: idea.body,
                  cta: 'Learn More',
                  visualDescription: idea.visualPrompt,
                  designVibe: 'Professional',
                  colorHex: '#0ea5e9'
              };

              try {
                  // PASS BOTH PRODUCT AND LOGO TO ENSURE CONSISTENCY
                  const img = await generateAdVisual(productSource, campaignInput.logo, concept, { x: 5, y: 5 }, undefined, "1:1");
                  finalPosts[i].imageUrl = img;
                  // Update state incrementally so user sees progress
                  setCampaignResult(prev => {
                      const updatedPosts = [...prev.posts];
                      updatedPosts[i] = { ...updatedPosts[i], imageUrl: img };
                      return { ...prev, posts: updatedPosts };
                  });
              } catch(e) { console.error("Failed image " + i); }
          }
          
          setLoadingProgress(100);
          setStep(AppStep.CAMPAIGN_RESULT);

      } catch (e) {
          alert("حدث خطأ أثناء إنشاء الحملة");
      } finally {
          setIsLoading(false);
          stopTimer();
          setGeneratingCampaignIndex(null);
      }
  };

  const handleRegenerateCampaignImage = async (index: number) => {
      if (!checkBalance(PRICE_IMAGE)) return;
      setGeneratingCampaignIndex(index);
      startTimer(15);
      try {
          const currentPost = campaignResult.posts[index];
          const uploadedImages = campaignInput.productImages.length > 0 ? campaignInput.productImages : [null];
          const productSource = campaignInput.type === 'PRODUCT' ? uploadedImages[index % uploadedImages.length] : null;

           const concept: AdConcept = {
                  id: `camp_regen_${index}`,
                  headline: currentPost.headline,
                  primaryText: currentPost.body,
                  cta: 'Learn More',
                  visualDescription: currentPost.visualPrompt + " (Alternative angle)",
                  designVibe: 'Professional',
                  colorHex: '#0ea5e9'
              };

          const newImg = await generateAdVisual(productSource, campaignInput.logo, concept, {x:5,y:5}, undefined, "1:1");
          
          setCampaignResult(prev => {
              const newPosts = [...prev.posts];
              newPosts[index] = { ...currentPost, imageUrl: newImg };
              return { ...prev, posts: newPosts };
          });
      } catch (e) { alert("فشل إعادة التوليد"); }
      finally { setGeneratingCampaignIndex(null); stopTimer(); }
  };

  const handleGenerateCampaignVideo = async () => {
      if (!campaignVideoDesc) { alert("أدخل وصف الفيديو"); return; }
      if (!checkBalance(PRICE_VIDEO)) return;

      setIsVideoGenerating(true);
      startTimer(60);
      setLoadingProgress(10);
      try {
           const fullPrompt = `Cinematic video for ${campaignInput.name} (${campaignInput.type}): ${campaignVideoDesc}`;
           const refined = await generateVideoPrompt({ niche: campaignInput.description } as any, fullPrompt);
           setLoadingProgress(50);
           // Pass the first product image if available
           const productImage = campaignInput.productImages?.[0] || null;
           const videoUrl = await generateVideoAd(refined, productImage);
           setCampaignResult(prev => ({ ...prev, videoUrl: videoUrl }));
      } catch (e) { alert("فشل توليد الفيديو"); }
      finally { 
          stopTimer();
          setLoadingProgress(0);
          setIsVideoGenerating(false); 
      }
  };

  const handleGenerateImage = async () => {
    if (!checkBalance(PRICE_IMAGE)) return; 

    setIsGeneratingImage(true);
    setGeneratedImage(null); // Clear previous to show loading state
    startTimer(15);
    try {
      const tempConcept: AdConcept = { id: 'single', headline: brandProfile.businessName || '', primaryText: '', cta: '', visualDescription: productGenDescription, designVibe: 'Professional', colorHex: '#0ea5e9' };
      const image = await generateAdVisual(brandProfile.productImage, brandProfile.logoImage, tempConcept, logoPosition, customVisualPrompt);
      setGeneratedImage(image);
    } catch (e) { alert("فشل توليد الصورة."); } 
    finally { setIsGeneratingImage(false); stopTimer(); }
  };
  
  const handleGenerateVideo = async () => {
      const promptToUse = videoPrompt || productGenDescription;
      if (!promptToUse) { alert('أدخل وصف الفيديو'); return; }
      if (!checkBalance(PRICE_VIDEO)) return;

      setIsVideoGenerating(true);
      setGeneratedVideoUrl(null);
      startTimer(60);
      try {
          const fullPrompt = `Cinematic video for ${brandProfile.businessName} (${brandProfile.niche}): ${promptToUse}`;
          const refined = await generateVideoPrompt(brandProfile, promptToUse);
          const videoUrl = await generateVideoAd(refined, brandProfile.productImage);
          setGeneratedVideoUrl(videoUrl);
      } catch (e: any) { alert("فشل توليد الفيديو."); } 
      finally { setIsVideoGenerating(false); stopTimer(); }
  };

  const handleExecuteDayPlan = async () => {
     if (!productGenDescription) return;
     if (!generatedPlan || selectedPlanDayIndex === null) return;

     const currentDay = generatedPlan.schedule[selectedPlanDayIndex];
     
     // COST CHECK
     const cost = currentDay.type === 'CAROUSEL' ? PRICE_CAROUSEL : PRICE_IMAGE;
     if (!checkBalance(cost)) return; 

     setIsGeneratingImage(true);
     setGeneratedImage(null);
     setGeneratedImages([]);
     startTimer(currentDay.type === 'CAROUSEL' ? 45 : 15);
     
     // Use day title as headline if possible, otherwise business name
     const dayTitle = currentDay.title || brandProfile.businessName || '';
     const imageToUse = planProductImage || brandProfile.productImage;

     try {
         if (currentDay.type === 'CAROUSEL') {
             // ATOMIC CAROUSEL GENERATION (4 IMAGES)
             const tempImages: string[] = [];
             for(let i=1; i<=4; i++) {
                 const carouselConcept: AdConcept = { 
                     id: `temp_carousel_${i}`, 
                     headline: dayTitle, 
                     primaryText: `${currentDay.description} (Slide ${i})`, 
                     cta: '', 
                     visualDescription: `${productGenDescription} - Slide ${i} of 4, minimalist, sequence part ${i}`, 
                     designVibe: 'Professional, Connected Sequence', 
                     colorHex: '#0ea5e9' 
                 };
                 // Generate each slide
                 const img = await generateAdVisual(imageToUse, brandProfile.logoImage, carouselConcept, logoPosition, undefined, "1:1");
                 tempImages.push(img);
             }
             setGeneratedImages(tempImages);
         } else {
             // SINGLE IMAGE
             const tempConcept: AdConcept = { id: 'temp', headline: dayTitle, primaryText: '', cta: '', visualDescription: productGenDescription, designVibe: 'Professional, Engaging', colorHex: '#0ea5e9' };
             const image = await generateAdVisual(imageToUse, brandProfile.logoImage, tempConcept, logoPosition, undefined, "1:1");
             setGeneratedImage(image);
         }
     } catch(e) { alert("فشل توليد المحتوى"); } 
     finally { setIsGeneratingImage(false); stopTimer(); }
  };

  // --- STANDARD HELPERS ---
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, field: 'productImage' | 'logoImage' | 'planProductImage') => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (field === 'planProductImage') {
            setPlanProductImage(reader.result as string);
        } else {
            setBrandProfile(prev => ({ ...prev, [field]: reader.result as string }));
        }
      };
      reader.readAsDataURL(file);
    }
  };
  const handleNameGeneration = async () => {
    if (!planInput.niche) { alert("أدخل المجال."); return; }
    setIsGeneratingNames(true);
    startTimer(5);
    try { const names = await generateBusinessNames(planInput.niche); setSuggestedNames(names); } catch (e) { alert("فشل اقتراح الأسماء."); } 
    finally { setIsGeneratingNames(false); stopTimer(); }
  };
  const handleLogoGeneration = async () => {
    if (!brandProfile.businessName || !planInput.niche) { alert("أدخل الاسم والمجال."); return; }
    setIsGeneratingLogo(true);
    startTimer(15);
    try { const logo = await generateLogo(brandProfile.businessName, planInput.niche); setBrandProfile(prev => ({ ...prev, logoImage: logo })); } catch (e) { alert("فشل توليد الشعار."); } 
    finally { setIsGeneratingLogo(false); stopTimer(); }
  };
  
  const handleGeneratePlan = async () => {
    if (!planInput.niche || planInput.goals.length === 0) { alert("أدخل المجال والأهداف."); return; }
    setIsLoading(true);
    startTimer(30);
    setLoadingProgress(10);
    setLoadingText("جاري تحليل الجمهور والمجال...");

    try {
        const fakeProgress = setInterval(() => {
            setLoadingProgress(prev => Math.min(prev + 5, 90));
        }, 500);

        const plan = await generateMarketingPlan(planInput);
        clearInterval(fakeProgress);
        setLoadingProgress(100);
        
        if (plan && plan.schedule && plan.schedule.length > 0) {
            setGeneratedPlan(plan);
            setStep(AppStep.MARKETING_PLAN_RESULT);
            setBrandProfile(prev => ({ ...prev, niche: planInput.niche, description: plan.strategySummary, businessName: brandProfile.businessName }));
        } else {
            alert("حدث خطأ في البيانات المستقبلة، يرجى المحاولة مرة أخرى.");
        }
    } catch (e) { alert("فشل توليد الخطة."); } 
    finally { setIsLoading(false); stopTimer(); setLoadingProgress(0); }
  };
  
  const handleCreateContentFromPlan = (day: PlanDay, index: number, mode: 'IMAGE' | 'VIDEO') => {
      setAppMode(mode);
      setSelectedPlanDayIndex(index);
      setProductGenDescription(`${day.title}: ${day.description}`);
      setVideoPrompt(`${day.title}: ${day.description}`); 
      setLogoPosition({ x: 40, y: 5 }); 
      setGeneratedImage(null);
      setGeneratedImages([]); // Clear carousel
      setGeneratedVideoUrl(null);
      setPlanProductImage(null); // Reset specific image
      setStep(AppStep.PLAN_EXECUTION);
  };
  
  const handleActivateRestDay = async (index: number, type: 'IMAGE' | 'VIDEO') => {
      if (!generatedPlan) return;
      if (!checkBalance(type === 'IMAGE' ? PRICE_IMAGE : PRICE_VIDEO)) return;

      setIsRegeneratingDay(index);
      startTimer(5);
      try {
          const currentDay = generatedPlan.schedule[index];
          const newContent = await regenerateDayContent(planInput.niche, { ...currentDay, type });
          
          const newSchedule = [...generatedPlan.schedule];
          newSchedule[index] = { 
              ...currentDay, 
              type: type, 
              title: newContent.title, 
              description: newContent.description,
              budgetAllocation: 10 // Assign budget from reserve
          };
          setGeneratedPlan({ ...generatedPlan, schedule: newSchedule });
      } catch (e) { alert("فشل تفعيل اليوم"); }
      finally { setIsRegeneratingDay(null); stopTimer(); }
  };

  const handleRegeneratePrompt = async () => {
      if (selectedPlanDayIndex === null || !generatedPlan) return;
      setIsRegeneratingDay(selectedPlanDayIndex); 
      startTimer(5);
      const currentDay = generatedPlan.schedule[selectedPlanDayIndex];
      try {
          const newContent = await regenerateDayContent(planInput.niche, currentDay);
          setProductGenDescription(`${newContent.title}: ${newContent.description}`);
          setVideoPrompt(`${newContent.title}: ${newContent.description}`);
          const newSchedule = [...generatedPlan.schedule];
          newSchedule[selectedPlanDayIndex] = { ...currentDay, title: newContent.title, description: newContent.description };
          setGeneratedPlan({ ...generatedPlan, schedule: newSchedule });
      } catch (e) { alert("فشل توليد وصف جديد."); } 
      finally { setIsRegeneratingDay(null); stopTimer(); }
  };

  const handleSavePlanImage = () => {
      if (!generatedPlan || selectedPlanDayIndex === null) return;
      // Allow saving if ANY content exists (Image, Video, or Carousel)
      if (!generatedImage && !generatedVideoUrl && generatedImages.length === 0) return;
      
      const newSchedule = [...generatedPlan.schedule];
      if (generatedVideoUrl) {
          newSchedule[selectedPlanDayIndex] = { ...newSchedule[selectedPlanDayIndex], generatedVideo: generatedVideoUrl };
      } else if (generatedImages.length > 0) {
          newSchedule[selectedPlanDayIndex] = { ...newSchedule[selectedPlanDayIndex], generatedImages: generatedImages };
      } else if (generatedImage) {
          newSchedule[selectedPlanDayIndex] = { ...newSchedule[selectedPlanDayIndex], generatedImage: generatedImage };
      }
      setGeneratedPlan({ ...generatedPlan, schedule: newSchedule });
      setStep(AppStep.MARKETING_PLAN_RESULT);
  };
  
  const handleDownloadPlanPDF = async () => {
    if (!generatedPlan || !planResultRef.current) return;
    const btn = document.getElementById('pdf-btn');
    if(btn) btn.innerText = "جاري المعالجة...";

    try {
        // 1. CLONE THE ELEMENT
        // We clone to modify styles for PDF without affecting the UI
        const originalElement = planResultRef.current;
        const clone = originalElement.cloneNode(true) as HTMLElement;

        // 2. SETUP OFF-SCREEN CONTAINER
        // This ensures specific width (A4 ratio friendly) and no scrollbars
        const container = document.createElement('div');
        container.style.position = 'absolute';
        container.style.top = '-10000px';
        container.style.left = '0';
        container.style.width = '1120px'; // Fixed width for consistent font scaling
        container.style.zIndex = '-1';
        container.appendChild(clone);
        document.body.appendChild(container);

        // --- DOM MANIPULATIONS FOR PDF ONLY ---

        // A. Terminology: "الميزانية الإعلانية"
        const budgetLabel = clone.querySelector('.text-sm.font-semibold.uppercase');
        if (budgetLabel) budgetLabel.textContent = "الميزانية الإعلانية";

        // B. Tone Down Pricing (Visuals)
        // Find emerald badges and turn them gray/neutral
        const priceBadges = clone.querySelectorAll('.bg-emerald-50');
        priceBadges.forEach((badge) => {
            badge.className = badge.className.replace('bg-emerald-50', 'bg-slate-50').replace('border-emerald-100', 'border-slate-100');
            const text = badge.querySelector('.text-emerald-700, .text-emerald-600');
            if (text) {
                text.classList.remove('text-emerald-700', 'text-emerald-600');
                text.classList.add('text-slate-600');
            }
        });

        // C. Clean Titles (Remove Emojis & Shorten)
        const dayTitles = clone.querySelectorAll('h4');
        const removeEmojis = (str: string) => str.replace(/([\u2700-\u27BF]|[\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|[\u2011-\u26FF]|\uD83E[\uDD10-\uDDFF])/g, '').trim();
        
        dayTitles.forEach((h4) => {
             const cleanText = removeEmojis(h4.textContent || "");
             h4.textContent = cleanText;
             // Ensure font consistency
             (h4 as HTMLElement).style.fontSize = "18px"; 
             (h4 as HTMLElement).style.marginBottom = "4px";
        });

        // D. Visual Cleanup (Reduce Gaps)
        const grid = clone.querySelector('.grid');
        if (grid) {
            (grid as HTMLElement).style.gap = '16px'; 
        }

        // E. Add Disclaimer Footer
        const footer = document.createElement('div');
        footer.style.marginTop = '40px';
        footer.style.paddingTop = '20px';
        footer.style.borderTop = '1px solid #e2e8f0';
        footer.style.textAlign = 'center';
        footer.style.color = '#94a3b8';
        footer.style.fontSize = '12px';
        footer.style.fontFamily = 'Cairo, sans-serif';
        footer.innerHTML = "هذه الخطة مبدئية وقابلة للتعديل حسب التنفيذ والنتائج.";
        clone.appendChild(footer);

        // 3. CAPTURE
        const canvas = await html2canvas(clone, { 
            scale: 2, 
            useCORS: true,
            backgroundColor: "#ffffff",
            logging: false
        });

        // 4. CLEANUP
        document.body.removeChild(container);

        // 5. GENERATE PDF
        const imgData = canvas.toDataURL('image/png');
        const pdf = new jsPDF('p', 'mm', 'a4');
        const imgWidth = 210; 
        const pageHeight = 297; 
        const imgHeight = (canvas.height * imgWidth) / canvas.width;
        let heightLeft = imgHeight;
        let position = 0;

        pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;

        while (heightLeft > 0) {
            position = heightLeft - imgHeight;
            pdf.addPage();
            pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
            heightLeft -= pageHeight;
        }

        pdf.save(`LOOP-Studio-Plan-${new Date().toISOString().split('T')[0]}.pdf`);

    } catch (e) { 
        alert("حدث خطأ أثناء إنشاء PDF"); 
        console.error(e);
    } finally {
        if(btn) btn.innerText = "📄 تحميل PDF (A4)";
    }
  };

  const togglePlanGoal = (goal: string) => {
    setPlanInput(prev => {
        const exists = prev.goals.includes(goal);
        return exists ? { ...prev, goals: prev.goals.filter(g => g !== goal) } : { ...prev, goals: [...prev.goals, goal] };
    });
  };
  
  const handleDownloadImage = () => {
    // ATOMIC CAROUSEL DOWNLOAD
    if (generatedImages.length > 0) {
        downloadAsZip(generatedImages, `loop-carousel-${Date.now()}.zip`);
        return;
    }

    if (generatedImage) {
      const link = document.createElement('a');
      link.href = generatedImage;
      link.download = `loop-creative-${Date.now()}.png`;
      link.click();
    }
  };

  const handleDownloadLogo = () => {
     if (brandProfile.logoImage) {
      const link = document.createElement('a');
      link.href = brandProfile.logoImage;
      link.download = `logo-${Date.now()}.png`;
      link.click();
    }
  };
  
  const handleDownloadVideo = async (url: string) => {
    // Since we now use Blob URLs for playback, download is simple
    const link = document.createElement('a');
    link.href = url;
    link.download = `LOOP-Studio-Reel-${Date.now()}.mp4`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const Header = () => (
      <div className="fixed top-0 left-0 right-0 h-16 bg-white/90 backdrop-blur-md border-b border-slate-200 z-50 flex items-center justify-between px-6 shadow-sm" dir="rtl">
          <div className="font-black text-2xl text-slate-800 tracking-tighter cursor-pointer" onClick={() => setStep(AppStep.LANDING)}>LOOP Studio</div>
          <div className="flex items-center gap-4">
              <div className="flex items-center gap-2 bg-emerald-50 px-4 py-2 rounded-full border border-emerald-100">
                  <span className="text-sm font-bold text-slate-500">الرصيد:</span>
                  <span className="text-xl font-bold text-emerald-600">{balance.toFixed(1)}</span>
                  <span className="text-xs text-emerald-600 font-bold">دينار</span>
              </div>
              <button onClick={() => setStep(AppStep.STORE)} className="bg-gradient-to-r from-sky-500 to-indigo-500 text-white font-bold py-2 px-6 rounded-full shadow-lg hover:shadow-xl hover:-translate-y-0.5 transition-all">
                 🛒 المتجر
              </button>
          </div>
      </div>
  );

  if (step === AppStep.API_CHECK) {
      return (
          <div className={`min-h-screen flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br ${COLORS.bgGradient}`} dir="rtl">
              <h1 className="text-4xl font-bold mb-6 text-sky-600">متطلب أساسي لـ Veo</h1>
              <button onClick={handleSelectApiKey} className="font-bold py-3 px-8 rounded-full shadow-lg text-white bg-sky-500 hover:bg-sky-600 transition-all">🔑 ربط مفتاح Google AI Studio</button>
          </div>
      );
  }

  if (step === AppStep.STORE) {
      return (
          <div className={`min-h-screen pt-24 pb-10 px-4 bg-slate-50`} dir="rtl">
              <Header />
              <div className="max-w-5xl mx-auto text-center">
                  <h1 className="text-4xl font-bold text-slate-800 mb-4">متجر الرصيد</h1>
                  <p className="text-slate-500 mb-10 text-lg">اشحن رصيدك لتتمكن من توليد الصور والفيديوهات والحملات الإعلانية.</p>
                  
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                      <div className="bg-white p-8 rounded-3xl shadow-lg hover:shadow-2xl transition-all border border-slate-100 flex flex-col">
                          <h3 className="text-2xl font-bold text-slate-700 mb-2">باقة البداية</h3>
                          <div className="text-5xl font-extrabold text-sky-500 mb-6">10 <span className="text-lg text-slate-400">دينار</span></div>
                          <button onClick={() => setBalance(prev => prev + 10)} className="w-full py-4 rounded-xl font-bold bg-sky-100 text-sky-600 hover:bg-sky-500 hover:text-white transition-all">شراء الآن</button>
                      </div>
                      <div className="bg-white p-8 rounded-3xl shadow-xl hover:shadow-2xl transition-all border-2 border-indigo-500 transform scale-105 relative flex flex-col">
                          <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-indigo-500 text-white px-4 py-1 rounded-full text-sm font-bold shadow-lg">الأكثر طلباً</div>
                          <h3 className="text-2xl font-bold text-slate-800 mb-2">باقة المحترف</h3>
                          <div className="text-5xl font-extrabold text-indigo-600 mb-6">50 <span className="text-lg text-slate-400">دينار</span></div>
                          <button onClick={() => setBalance(prev => prev + 50)} className="w-full py-4 rounded-xl font-bold bg-gradient-to-r from-sky-500 to-indigo-600 text-white hover:shadow-lg transition-all">شراء الآن</button>
                      </div>
                      <div className="bg-white p-8 rounded-3xl shadow-lg hover:shadow-2xl transition-all border border-slate-100 flex flex-col">
                          <h3 className="text-2xl font-bold text-slate-700 mb-2">باقة الشركات</h3>
                          <div className="text-5xl font-extrabold text-slate-800 mb-6">100 <span className="text-lg text-slate-400">دينار</span></div>
                          <button onClick={() => setBalance(prev => prev + 100)} className="w-full py-4 rounded-xl font-bold bg-slate-100 text-slate-600 hover:bg-slate-800 hover:text-white transition-all">شراء الآن</button>
                      </div>
                  </div>
                  <button onClick={() => setStep(AppStep.LANDING)} className="mt-12 text-slate-400 hover:text-slate-600 underline">عودة للرئيسية</button>
              </div>
          </div>
      );
  }

  if (step === AppStep.LANDING) {
    return (
      <div className={`min-h-screen flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br ${COLORS.bgGradient}`} dir="rtl">
        <Header />
        <div className="max-w-4xl mx-auto space-y-8 flex flex-col items-center animate-fade-in-up mt-10">
          <h1 className="text-6xl md:text-8xl font-extrabold tracking-tighter mb-4 text-slate-900 drop-shadow-sm">LOOP Studio</h1>
          <p className="text-xl max-w-2xl mx-auto leading-relaxed text-slate-600">شريكك الاستراتيجي في التسويق. ابدأ بإنشاء <span className="text-sky-600 font-bold">خطة تسويقية متكاملة مجاناً</span>.</p>
          <div className="w-full max-w-md mt-6 space-y-4">
              <button onClick={() => setStep(AppStep.MARKETING_PLAN_INPUT)} className="w-full px-8 py-6 text-2xl font-bold text-white transition-all duration-200 rounded-2xl shadow-xl hover:shadow-2xl hover:-translate-y-1 bg-gradient-to-r from-sky-500 to-indigo-500">🚀 إنشاء خطة تسويقية مجانية</button>
              <button onClick={() => setStep(AppStep.CAMPAIGN_TYPE_SELECT)} className="w-full px-8 py-6 text-2xl font-bold text-white transition-all duration-200 rounded-2xl shadow-xl hover:shadow-2xl hover:-translate-y-1 bg-gradient-to-r from-rose-500 to-orange-500">📢 إنشاء حملة إعلانية (10 دنانير)</button>
          </div>
          <div className="grid grid-cols-2 gap-6 w-full max-w-lg mt-4">
            <button onClick={() => { setAppMode('IMAGE'); setStep(AppStep.BRAND_INPUT); }} className="group relative overflow-hidden rounded-2xl p-6 bg-white border border-slate-100 shadow-lg hover:shadow-2xl transition-all duration-300 transform hover:-translate-y-1 text-right">
                <div className="mb-4 w-12 h-12 rounded-xl bg-sky-50 flex items-center justify-center text-2xl">🖼️</div>
                <h3 className="text-lg font-bold text-slate-800 mb-1">تصميم صورة</h3>
                <p className="text-xs text-slate-500 text-sky-600 font-bold">0.5 دينار</p>
            </button>
            <button onClick={() => { setAppMode('VIDEO'); setStep(AppStep.BRAND_INPUT); }} className="group relative overflow-hidden rounded-2xl p-6 bg-white border border-slate-100 shadow-lg hover:shadow-2xl transition-all duration-300 transform hover:-translate-y-1 text-right">
                <div className="mb-4 w-12 h-12 rounded-xl bg-purple-50 flex items-center justify-center text-2xl">🎥</div>
                <h3 className="text-lg font-bold text-slate-800 mb-1">إنشاء ريلز</h3>
                <p className="text-xs text-slate-500 text-purple-600 font-bold">5 دينار</p>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (step === AppStep.CAMPAIGN_TYPE_SELECT) {
      return (
          <div className={`min-h-screen pt-24 pb-10 px-4 bg-slate-50`} dir="rtl">
              <Header />
              <div className="max-w-4xl mx-auto text-center">
                  <h1 className="text-3xl font-bold text-slate-800 mb-8">اختر نوع الحملة</h1>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      <button onClick={() => { setCampaignInput({...campaignInput, type: 'PRODUCT'}); setStep(AppStep.CAMPAIGN_INPUT); }} className="p-10 rounded-3xl bg-white shadow-xl hover:shadow-2xl transition-all border-2 border-transparent hover:border-sky-500 group">
                          <div className="text-6xl mb-4 group-hover:scale-110 transition-transform">🛍️</div>
                          <h2 className="text-2xl font-bold text-slate-800">منتجات</h2>
                      </button>
                      <button onClick={() => { setCampaignInput({...campaignInput, type: 'SERVICE'}); setStep(AppStep.CAMPAIGN_INPUT); }} className="p-10 rounded-3xl bg-white shadow-xl hover:shadow-2xl transition-all border-2 border-transparent hover:border-indigo-500 group">
                          <div className="text-6xl mb-4 group-hover:scale-110 transition-transform">🤝</div>
                          <h2 className="text-2xl font-bold text-slate-800">خدمات</h2>
                      </button>
                  </div>
                  <button onClick={() => setStep(AppStep.LANDING)} className="mt-8 text-slate-400">إلغاء</button>
              </div>
          </div>
      );
  }

  if (step === AppStep.CAMPAIGN_INPUT) {
      const isProduct = campaignInput.type === 'PRODUCT';
      return (
          <div className={`min-h-screen pt-24 pb-10 px-4 bg-slate-50`} dir="rtl">
              <Header />
              <div className="max-w-2xl mx-auto bg-white p-8 rounded-3xl shadow-xl">
                  <h1 className="text-2xl font-bold text-slate-800 mb-6">إعداد حملة {isProduct ? 'المنتجات' : 'الخدمات'}</h1>
                  
                  <div className="space-y-6">
                      <div>
                          <label className="block font-bold text-slate-700 mb-2">{isProduct ? 'اسم المنتج / الشركة' : 'اسم الشركة / الخدمة'}</label>
                          <input type="text" value={campaignInput.name} onChange={(e) => setCampaignInput({...campaignInput, name: e.target.value})} className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900" placeholder="مثال: متجر الأناقة" />
                      </div>
                      <div>
                          <label className="block font-bold text-slate-700 mb-2">الشعار</label>
                          <div className="grid grid-cols-2 gap-4">
                              <button onClick={() => campaignLogoInputRef.current?.click()} className="py-3 bg-sky-50 text-sky-600 rounded-xl font-bold border border-sky-100 hover:bg-sky-100">📤 رفع شعار</button>
                              <button onClick={handleCampaignLogoGenerate} disabled={isGeneratingLogo} className="py-3 bg-indigo-50 text-indigo-600 rounded-xl font-bold border border-indigo-100 hover:bg-indigo-100 flex items-center justify-center gap-2">
                                  {isGeneratingLogo ? <><InfinityLoader size="text-xl"/> <span className="text-xs">{remainingSeconds}s</span></> : '✨ توليد (AI)'}
                              </button>
                          </div>
                          <input type="file" ref={campaignLogoInputRef} onChange={handleCampaignLogoUpload} className="hidden" accept="image/*" />
                          {campaignInput.logo && (
                            <div className="mt-4 flex items-center justify-between border p-2 rounded-xl bg-slate-50">
                                <img src={campaignInput.logo} className="h-16 object-contain" />
                                <a href={campaignInput.logo} download="generated-logo.png" className="text-xs bg-slate-200 px-3 py-1 rounded hover:bg-slate-300">تنزيل</a>
                            </div>
                          )}
                      </div>
                      {isProduct && (
                          <div>
                              <label className="block font-bold text-slate-700 mb-2">صور المنتجات (حتى 8 صور)</label>
                              <div onClick={() => campaignProductInputRef.current?.click()} className="border-2 border-dashed border-slate-300 rounded-xl p-8 text-center cursor-pointer hover:bg-slate-50 hover:border-sky-400 transition-all">
                                  <p className="text-slate-500">اضغط لرفع الصور</p>
                              </div>
                              <input type="file" multiple ref={campaignProductInputRef} onChange={handleCampaignImageUpload} className="hidden" accept="image/*" />
                              <div className="flex gap-2 mt-4 overflow-x-auto pb-2">
                                  {campaignInput.productImages.map((img, i) => (
                                      <img key={i} src={img} className="h-16 w-16 object-cover rounded-lg border border-slate-200" />
                                  ))}
                              </div>
                          </div>
                      )}
                      <div>
                          <label className="block font-bold text-slate-700 mb-2">{isProduct ? 'وصف المنتج' : 'وصف الخدمة'}</label>
                          <textarea value={campaignInput.description} onChange={(e) => setCampaignInput({...campaignInput, description: e.target.value})} className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 h-32 text-slate-900" placeholder="اكتب وصفاً جذاباً..." />
                      </div>
                      <div className="bg-orange-50 p-4 rounded-xl border border-orange-100">
                          <p className="text-sm text-orange-800 font-bold">تكلفة الحملة: 10 دنانير</p>
                          <p className="text-xs text-orange-600">ستحصل على 8 أفكار محتوى + 8 تصاميم + 1 فيديو.</p>
                      </div>
                      <button onClick={handleGenerateCampaign} disabled={isLoading} className="w-full py-4 bg-gradient-to-r from-rose-500 to-orange-500 text-white font-bold rounded-xl shadow-lg hover:shadow-xl transition-all flex items-center justify-center gap-2">
                          {isLoading ? <><InfinityLoader size="text-2xl" /> {remainingSeconds}s</> : '🚀 توليد الحملة (10 دنانير)'}
                      </button>
                      <button onClick={() => setStep(AppStep.CAMPAIGN_TYPE_SELECT)} className="w-full py-2 text-slate-400">رجوع</button>
                  </div>
              </div>
              <ProgressModal isOpen={isLoading} progress={loadingProgress} text={loadingText} seconds={remainingSeconds} />
          </div>
      );
  }

  if (step === AppStep.CAMPAIGN_RESULT) {
      return (
          <div className={`min-h-screen pt-24 pb-10 px-4 bg-slate-50`} dir="rtl">
              <Header />
              <div className="max-w-6xl mx-auto">
                  <div className="flex justify-between items-center mb-8">
                      <h1 className="text-3xl font-bold text-slate-800">نتائج الحملة الإعلانية</h1>
                      <button onClick={() => setStep(AppStep.LANDING)} className="text-slate-500 border px-4 py-2 rounded-lg bg-white">خروج</button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
                      {campaignResult.posts.map((post, idx) => (
                          <div key={idx} className="bg-white rounded-xl shadow-md border border-slate-100 overflow-hidden flex flex-col h-full">
                              <div className="aspect-square bg-slate-100 relative">
                                  {post.imageUrl ? (
                                     <img src={post.imageUrl} className="w-full h-full object-cover" />
                                  ) : (
                                     <div className="absolute inset-0 flex items-center justify-center text-slate-400 bg-slate-50 animate-pulse">
                                         {generatingCampaignIndex === idx ? <InfinityLoader size="text-2xl" color="text-sky-500"/> : <span>قيد التوليد...</span>}
                                     </div>
                                  )}
                                  {generatingCampaignIndex === idx && post.imageUrl && (
                                      <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                                          <InfinityLoader size="text-2xl" />
                                      </div>
                                  )}
                              </div>
                              <div className="p-4 flex-grow flex flex-col">
                                  <h3 className="font-bold text-slate-800 mb-2 line-clamp-1">{post.headline}</h3>
                                  <p className="text-sm text-slate-500 line-clamp-3 mb-4 flex-grow">{post.body}</p>
                                  <div className="flex gap-2 mt-auto">
                                      <button onClick={() => { if (!post.imageUrl) return; const link = document.createElement('a'); link.href = post.imageUrl; link.download = `campaign-${idx}.png`; link.click(); }} disabled={!post.imageUrl} className="flex-1 py-2 bg-slate-100 text-slate-700 rounded-lg text-xs font-bold hover:bg-slate-200 disabled:opacity-50">تنزيل</button>
                                      <button onClick={() => handleRegenerateCampaignImage(idx)} disabled={generatingCampaignIndex !== null || !post.imageUrl} className="flex-1 py-2 bg-sky-50 text-sky-600 rounded-lg text-xs font-bold hover:bg-sky-100 border border-sky-100 disabled:opacity-50">تجديد</button>
                                  </div>
                              </div>
                          </div>
                      ))}
                  </div>
                  <div className="bg-white p-8 rounded-3xl shadow-xl border border-slate-100 mb-12">
                      <h2 className="text-2xl font-bold text-slate-800 mb-4 flex items-center gap-2">🎥 إنشاء ريلز للحملة (5 دنانير)</h2>
                      <div className="flex flex-col md:flex-row gap-6">
                          <div className="flex-1 space-y-4">
                              <label className="text-sm text-slate-500 font-bold block mb-1">وصف الفيديو</label>
                              <textarea value={campaignVideoDesc} onChange={(e) => setCampaignVideoDesc(e.target.value)} className="w-full p-4 rounded-xl bg-slate-50 border border-slate-200 h-32 focus:ring-2 focus:ring-rose-200 outline-none text-slate-900" placeholder="وصف الفيديو..." />
                              <button onClick={handleGenerateCampaignVideo} disabled={isVideoGenerating} className="w-full py-3 bg-gradient-to-r from-rose-500 to-pink-600 text-white font-bold rounded-xl shadow-lg hover:shadow-xl transition-all flex items-center justify-center gap-2">
                                  {isVideoGenerating ? <><InfinityLoader size="text-xl" /> {remainingSeconds}s</> : '🎬 توليد الريلز'}
                              </button>
                              {isVideoGenerating && <div className="text-xs text-rose-500 font-bold text-center">جاري المعالجة... يرجى الانتظار {loadingProgress}%</div>}
                          </div>
                          <div className="flex-1 bg-black rounded-xl aspect-[9/16] md:max-w-[350px] mx-auto flex items-center justify-center relative overflow-hidden shadow-2xl border-4 border-slate-900">
                              {campaignResult.videoUrl ? (
                                  <>
                                    <video 
                                        src={campaignResult.videoUrl} 
                                        controls 
                                        className="w-full h-full object-cover rounded-lg" 
                                        crossOrigin="anonymous" 
                                        playsInline 
                                    />
                                    <button onClick={() => handleDownloadVideo(campaignResult.videoUrl!)} className="absolute top-4 right-4 bg-white/20 hover:bg-white/40 backdrop-blur-md p-2 rounded-full text-white z-10">⬇️</button>
                                  </>
                              ) : (
                                  <div className="text-slate-500 text-center p-4">
                                      <div className="text-4xl mb-2">🎞️</div>
                                      <p>{isVideoGenerating ? 'جاري إنشاء الفيديو...' : 'لم يتم توليد فيديو بعد'}</p>
                                  </div>
                              )}
                          </div>
                      </div>
                  </div>
              </div>
          </div>
      );
  }

  if (step === AppStep.MARKETING_PLAN_INPUT) {
    return (
        <div className={`min-h-screen pt-24 pb-10 px-4 bg-gradient-to-b ${COLORS.bgGradient}`} dir="rtl">
            <Header />
            <div className="max-w-2xl w-full mx-auto mt-8">
                <div className="bg-white p-8 rounded-3xl shadow-xl space-y-8 border border-sky-100">
                    <div>
                        <label className="block text-lg font-bold mb-2 text-slate-700">ما هو مجال عملك؟</label>
                        <input type="text" value={planInput.niche} onChange={(e) => { const val = e.target.value; setPlanInput({...planInput, niche: val}); setBrandProfile({...brandProfile, niche: val}); }} placeholder="مثال: متجر عطور، عيادة أسنان..." className="w-full rounded-xl p-4 bg-slate-50 border-none outline-none focus:ring-2 focus:ring-sky-200 text-lg text-slate-900 placeholder-slate-400"/>
                    </div>
                    <div className="border-t border-slate-100 pt-6">
                        <label className="block text-lg font-bold mb-4 text-slate-700">اسم العمل التجاري</label>
                        <div className="flex gap-2">
                          <input type="text" value={brandProfile.businessName || ''} onChange={(e) => { const val = e.target.value; setBrandProfile({...brandProfile, businessName: val}); }} placeholder="مثال: LOOP Studio" className="flex-1 rounded-xl p-4 bg-slate-50 border-none outline-none focus:ring-2 focus:ring-sky-200 text-slate-900"/>
                          <button onClick={handleNameGeneration} disabled={isGeneratingNames || !planInput.niche} className="px-4 rounded-xl bg-indigo-50 text-indigo-600 hover:bg-indigo-100 font-bold border border-indigo-200 transition-colors disabled:opacity-50 min-w-[120px] flex items-center justify-center">
                              {isGeneratingNames ? <><InfinityLoader size="text-xl" color="text-indigo-600" /> {remainingSeconds}s</> : '✨ اقتراح أسماء'}
                          </button>
                        </div>
                         {suggestedNames.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-2">
                             {suggestedNames.map((name, i) => (<button key={i} onClick={() => { setBrandProfile({...brandProfile, businessName: name}); }} className="px-3 py-1.5 rounded-full text-xs font-bold bg-white border border-slate-200 text-slate-600 hover:border-indigo-400 hover:text-indigo-600 transition-all shadow-sm">{name}</button>))}
                          </div>
                        )}
                    </div>
                    <div className="border-t border-slate-100 pt-6">
                        <label className="block text-lg font-bold mb-4 text-slate-700">شعار العلامة التجارية</label>
                        <div className="grid grid-cols-2 gap-4 mb-4">
                            <button onClick={() => setLogoMode('upload')} className={`py-3 rounded-xl font-bold transition-all ${logoMode === 'upload' ? 'bg-sky-100 text-sky-700 border-2 border-sky-200' : 'bg-slate-50 text-slate-500'}`}>📤 رفع شعار</button>
                            <button onClick={() => setLogoMode('generate')} className={`py-3 rounded-xl font-bold transition-all ${logoMode === 'generate' ? 'bg-indigo-100 text-indigo-700 border-2 border-indigo-200' : 'bg-slate-50 text-slate-500'}`}>✨ توليد AI</button>
                        </div>
                        {logoMode === 'upload' ? (
                            <div onClick={() => logoInputRef.current?.click()} className="border-2 border-dashed border-slate-300 hover:border-sky-400 rounded-2xl h-40 flex items-center justify-center cursor-pointer bg-slate-50 transition-colors">
                                {brandProfile.logoImage ? <img src={brandProfile.logoImage} className="h-full object-contain p-2" /> : <span className="text-slate-400">اضغط لرفع الشعار</span>}
                            </div>
                        ) : (
                            <div className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-100">
                                <button onClick={handleLogoGeneration} disabled={isGeneratingLogo} className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold transition-all shadow-md disabled:opacity-50 flex items-center justify-center h-14">
                                    {isGeneratingLogo ? <><InfinityLoader /> {remainingSeconds}s</> : 'توليد الشعار الآن'}
                                </button>
                                {brandProfile.logoImage && (
                                    <div className="flex items-center justify-between bg-white p-2 rounded-lg shadow-sm">
                                        <img src={brandProfile.logoImage} className="h-16 object-contain" />
                                        <button onClick={() => handleDownloadLogo()} className="text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1 rounded border border-slate-300">تنزيل</button>
                                    </div>
                                )}
                            </div>
                        )}
                        <input type="file" ref={logoInputRef} onChange={(e) => handleFileUpload(e, 'logoImage')} className="hidden" accept="image/*" />
                    </div>
                    <div className="border-t border-slate-100 pt-6">
                        <label className="block text-lg font-bold mb-2 text-slate-700">الميزانية الشهرية المقترحة ($)</label>
                        <input type="number" min="150" value={planInput.monthlyBudget} onChange={(e) => setPlanInput({...planInput, monthlyBudget: Number(e.target.value)})} className="w-full rounded-xl p-4 bg-slate-50 border-none outline-none focus:ring-2 focus:ring-sky-200 text-lg text-slate-900"/>
                    </div>
                    <div>
                        <label className="block text-lg font-bold mb-2 text-slate-700">الأهداف الاستراتيجية</label>
                        <div className="grid grid-cols-2 gap-3">
                            {[{ key: 'SALES', label: '💰 زيادة المبيعات' }, { key: 'ENGAGEMENT', label: '💬 زيادة التفاعل' }, { key: 'AWARENESS', label: '📢 الوعي بالعلامة' }, { key: 'MIXED', label: '🔄 نمو متوازن' }].map((goal) => {
                                const isSelected = planInput.goals.includes(goal.key);
                                return (
                                <button key={goal.key} onClick={() => togglePlanGoal(goal.key)} className={`py-4 px-4 rounded-xl font-bold border-2 transition-all flex items-center justify-between ${isSelected ? 'bg-sky-50 border-sky-500 text-sky-700 shadow-sm' : 'bg-white border-slate-100 text-slate-400 hover:border-slate-300'}`}>
                                    <span>{goal.label}</span>
                                    {isSelected && <span className="text-sky-500">✓</span>}
                                </button>
                                );
                            })}
                        </div>
                    </div>
                    <button onClick={handleGeneratePlan} disabled={isLoading || !planInput.niche} className="w-full font-bold py-4 rounded-xl shadow-lg mt-4 disabled:opacity-50 flex items-center justify-center gap-2 text-white bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 transition-all h-16">
                        {isLoading ? <><InfinityLoader size="text-4xl" /> {remainingSeconds}s</> : 'توليد الخطة والجمهور المستهدف'}
                    </button>
                </div>
            </div>
            <ProgressModal isOpen={isLoading} progress={loadingProgress} text={loadingText} seconds={remainingSeconds} />
        </div>
    );
  }
  
  if (step === AppStep.MARKETING_PLAN_RESULT && generatedPlan) {
      return (
        <div className="min-h-screen pt-24 pb-10 px-4 bg-slate-50" dir="rtl">
            <Header />
            <div className="max-w-[1200px] mx-auto">
                <div className="flex justify-between items-center mb-8 no-print">
                   <div>
                       <h1 className="text-3xl font-bold text-slate-900">خطتك التسويقية الشاملة</h1>
                       <p className="text-sm mt-1 text-slate-500">ابدأ التنفيذ الآن.</p>
                   </div>
                   <div className="flex gap-2">
                      <button id="pdf-btn" onClick={handleDownloadPlanPDF} className="px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 shadow-lg text-white bg-rose-500 hover:bg-rose-600">📄 تحميل PDF (A4)</button>
                      <button onClick={() => setStep(AppStep.LANDING)} className="px-4 py-2 rounded-lg text-sm border bg-white border-slate-200 text-slate-600 hover:bg-slate-50">خروج</button>
                   </div>
                </div>
                <div ref={planResultRef} className="p-8 md:p-12 rounded-3xl shadow-2xl bg-white text-slate-800">
                    <div className="plan-header flex justify-between items-start mb-8 border-b-2 border-slate-100 pb-6">
                        <div>
                             <h2 className="text-4xl font-extrabold mb-2 text-slate-900">خطة التسويق الاستراتيجية</h2>
                             <h3 className="text-xl font-bold text-indigo-600">{brandProfile.businessName ? `${brandProfile.businessName} - ${planInput.niche}` : planInput.niche}</h3>
                             <p className="text-sm text-slate-500 mt-2 max-w-xl">{generatedPlan.strategySummary}</p>
                        </div>
                        <div className="flex gap-4 items-center">
                            {brandProfile.logoImage && <img src={brandProfile.logoImage} alt="Brand Logo" className="w-20 h-20 object-contain rounded-xl border border-slate-100" />}
                            <div className="text-left bg-slate-50 p-4 rounded-2xl border border-slate-100">
                                <div className="text-sm font-semibold uppercase tracking-wider text-slate-400">الميزانية</div>
                                <div className="text-3xl font-extrabold text-emerald-600">${generatedPlan.totalBudget}</div>
                            </div>
                        </div>
                    </div>
                    <div className="plan-grid grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 mb-10">
                        {generatedPlan.schedule?.map((day, index) => {
                             const isRest = day.type === 'REST' || day.type === 'COMMUNITY';
                             const isIdea = day.type === 'IDEA';
                             const isImage = day.type === 'IMAGE' || day.type === 'CAROUSEL' || day.type === 'STORY';
                             const isVideo = day.type === 'VIDEO' || day.type === 'REEL' || day.type === 'STORY';
                            
                            // Check if Day is Done
                            const isDone = day.generatedImage || day.generatedVideo || (day.generatedImages && day.generatedImages.length > 0);

                            return (
                                <div key={day.day} className={`border rounded-xl p-5 relative overflow-hidden flex flex-col h-full group transition-all ${isRest ? 'bg-slate-50 border-dashed border-slate-300 opacity-75 hover:opacity-100' : 'bg-white shadow-sm hover:shadow-md border-sky-100'}`}>
                                    {isRest && (
                                        <div className="absolute top-2 left-2 text-xs bg-slate-200 px-2 py-1 rounded text-slate-500 font-bold">استراحة 💤</div>
                                    )}
                                    {/* Rest Day Activation Overlay */}
                                    {isRest && (
                                        <div className="absolute inset-0 bg-slate-50/95 z-20 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity p-4 text-center">
                                            <p className="text-sm font-bold text-slate-600 mb-2">تفعيل هذا اليوم؟</p>
                                            <div className="flex gap-2">
                                                <button onClick={() => handleActivateRestDay(index, 'IMAGE')} className="bg-sky-500 text-white px-3 py-1 rounded-lg text-xs hover:bg-sky-600">🖼️ صورة</button>
                                                <button onClick={() => handleActivateRestDay(index, 'VIDEO')} className="bg-rose-500 text-white px-3 py-1 rounded-lg text-xs hover:bg-rose-600">🎥 فيديو</button>
                                            </div>
                                            {isRegeneratingDay === index && <div className="mt-2 text-xs text-sky-600 font-bold animate-pulse">جاري التوليد...</div>}
                                        </div>
                                    )}
                                    
                                    {/* --- MEDIA PREVIEW --- */}
                                    {day.generatedImage && (
                                        <div className="w-full aspect-square bg-slate-100 rounded-lg mb-4 overflow-hidden border border-slate-200 relative group">
                                            <img src={day.generatedImage} alt={`Post Day ${day.day}`} className="w-full h-full object-cover" />
                                            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                                <a href={day.generatedImage} download={`Day-${day.day}-Post.png`} className="text-white text-xs font-bold border border-white px-3 py-1 rounded hover:bg-white hover:text-black transition-colors" onClick={(e) => e.stopPropagation()}>تنزيل</a>
                                            </div>
                                        </div>
                                    )}
                                    {day.generatedVideo && (
                                        <div className="w-full aspect-[9/16] bg-black rounded-lg mb-4 overflow-hidden border border-slate-200 relative group">
                                            <video 
                                                src={day.generatedVideo} 
                                                className="w-full h-full object-cover" 
                                                controls 
                                                playsInline 
                                            />
                                            <div className="absolute top-2 right-2 z-10">
                                                 <button onClick={(e) => { e.stopPropagation(); handleDownloadVideo(day.generatedVideo!); }} className="bg-black/50 text-white p-2 rounded-full hover:bg-black/70 backdrop-blur-md" title="Download MP4">⬇️</button>
                                            </div>
                                        </div>
                                    )}
                                    {/* ATOMIC CAROUSEL PREVIEW (4-in-1) */}
                                    {day.generatedImages && day.generatedImages.length > 0 && (
                                        <div className="w-full aspect-square bg-slate-50 rounded-lg mb-4 overflow-hidden border border-slate-200 grid grid-cols-2 gap-0.5 relative group">
                                            {day.generatedImages.slice(0, 4).map((img, i) => (
                                                <img key={i} src={img} className="w-full h-full object-cover" />
                                            ))}
                                            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2">
                                                 <span className="text-white text-xs font-bold">4 شرائح (Carousel)</span>
                                                 <button 
                                                    onClick={(e) => { e.stopPropagation(); downloadAsZip(day.generatedImages!, `carousel-day-${day.day}.zip`); }} 
                                                    className="bg-white text-black text-xs font-bold px-3 py-1 rounded"
                                                 >
                                                    📦 تنزيل ZIP
                                                 </button>
                                            </div>
                                        </div>
                                    )}

                                    <div className="flex justify-between items-center mb-3">
                                        <span className="text-xs font-bold px-2 py-1 rounded bg-slate-200 text-slate-700">يوم {day.day}</span>
                                        {!isRest && day.budgetAllocation > 0 && <div className="flex items-center gap-1 bg-emerald-50 border border-emerald-100 px-2 py-1 rounded-lg"><span className="text-[10px] font-bold text-emerald-700">💰 {day.budgetAllocation}$</span></div>}
                                    </div>
                                    <div className="mb-4 flex-grow relative">
                                        <div className="flex items-center gap-2 mb-2">
                                            <span className={`text-[10px] px-2 py-0.5 rounded uppercase font-bold border ${isRest ? 'bg-slate-100 text-slate-500 border-slate-200' : isVideo ? 'bg-rose-50 text-rose-600 border-rose-100' : day.type === 'CAROUSEL' ? 'bg-purple-50 text-purple-600 border-purple-100' : 'bg-sky-50 text-sky-600 border-sky-100'}`}>
                                                {typeTranslations[day.type] || day.type}
                                            </span>
                                        </div>
                                        <h4 className={`font-bold mb-2 text-lg leading-tight ${isRest ? 'text-slate-400' : 'text-slate-800'}`}>{day.title}</h4>
                                        <p className="text-sm line-clamp-4 text-slate-500">{day.description}</p>
                                    </div>
                                    {!isRest && !isIdea && !isDone && (
                                        <div className="mt-3 pt-3 border-t border-slate-100 space-y-2 no-print">
                                            {day.type === 'CAROUSEL' ? (
                                                <button onClick={() => handleCreateContentFromPlan(day, index, 'IMAGE')} className="w-full py-2.5 rounded-xl bg-gradient-to-r from-purple-500 to-indigo-600 text-white font-bold shadow-md hover:shadow-lg transition-all text-sm">
                                                    🎠 إنشاء كاروسيل (4 صور)
                                                </button>
                                            ) : isImage ? (
                                                <button onClick={() => handleCreateContentFromPlan(day, index, 'IMAGE')} className="w-full py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 text-white font-bold shadow-md hover:shadow-lg transition-all text-sm">
                                                    🖼️ تصميم الصورة (0.5 دينار)
                                                </button>
                                            ) : isVideo ? (
                                                <button onClick={() => handleCreateContentFromPlan(day, index, 'VIDEO')} className="w-full py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 text-white font-bold shadow-md hover:shadow-lg transition-all text-sm">
                                                    🎥 إنشاء ريلز (5 دينار)
                                                </button>
                                            ) : null}
                                        </div>
                                    )}
                                    {isDone && (
                                        <div className="mt-2 pt-2 border-t border-slate-50 text-center no-print">
                                            <span className="text-xs font-bold flex items-center justify-center gap-1 text-emerald-600">✓ تم إنشاء المحتوى</span>
                                        </div>
                                    )}
                                </div>
                            )
                        })}
                    </div>
                </div>
            </div>
            <ProgressModal isOpen={isRegeneratingDay !== null} progress={100} text="جاري تحديث اليوم..." seconds={remainingSeconds} />
        </div>
      );
  }
  
  // AppStep.BRAND_INPUT & others...
  if (step === AppStep.BRAND_INPUT) {
    return (
      <div className={`min-h-screen text-white flex flex-col items-center py-10 px-4 bg-gradient-to-br ${COLORS.bgGradient}`} dir="rtl">
        <Header />
        <div className="max-w-3xl w-full text-center mt-20">
            <h1 className="text-3xl font-bold text-slate-800">توليد المحتوى الفردي</h1>
            <div className="bg-white p-8 rounded-3xl shadow-xl mt-8 text-right border border-sky-100 text-slate-600">
                <div className="mb-4">
                     <label className="block text-slate-700 font-bold mb-2">وصف المحتوى</label>
                     <textarea value={productGenDescription} onChange={e => setProductGenDescription(e.target.value)} className="w-full p-4 border rounded-xl text-slate-900" placeholder="وصف دقيق..."></textarea>
                </div>
                
                {/* NEW: SINGLE PRODUCT UPLOAD */}
                <div className="mb-6">
                    <label className="block text-slate-700 font-bold mb-2">صورة المنتج (اختياري)</label>
                    <div className="flex gap-4">
                        <button onClick={() => singleProductInputRef.current?.click()} className="px-4 py-2 bg-slate-100 text-slate-600 rounded-lg font-bold border hover:bg-slate-200">
                            {brandProfile.productImage ? 'تغيير الصورة' : 'رفع صورة منتج'}
                        </button>
                        {brandProfile.productImage && (
                            <img src={brandProfile.productImage} className="h-10 w-10 object-cover rounded border" />
                        )}
                        <input type="file" ref={singleProductInputRef} onChange={(e) => handleFileUpload(e, 'productImage')} className="hidden" accept="image/*" />
                    </div>
                </div>

                {appMode === 'IMAGE' ? (
                     <button onClick={handleExecuteDayPlan} disabled={isGeneratingImage} className="w-full py-3 bg-sky-600 text-white rounded-xl font-bold flex items-center justify-center gap-2">
                        {isGeneratingImage ? <><InfinityLoader /> {remainingSeconds}s</> : 'توليد الصورة'}
                     </button>
                ) : (
                     <button onClick={handleGenerateVideo} disabled={isVideoGenerating} className="w-full py-3 bg-purple-600 text-white rounded-xl font-bold flex items-center justify-center gap-2">
                        {isVideoGenerating ? <><InfinityLoader /> {remainingSeconds}s</> : 'توليد الريلز'}
                     </button>
                )}
                
                {generatedImage && appMode === 'IMAGE' && (
                    <div className="mt-6 border p-2 rounded-xl">
                        <img src={generatedImage} className="w-full rounded-lg" />
                        <button onClick={handleDownloadImage} className="mt-2 w-full py-2 bg-slate-200 text-slate-800 rounded-lg font-bold">تنزيل</button>
                    </div>
                )}
                
                {generatedVideoUrl && appMode === 'VIDEO' && (
                    <div className="mt-6 border p-2 rounded-xl bg-black">
                         <video 
                            src={generatedVideoUrl} 
                            controls 
                            className="w-full rounded-lg" 
                            crossOrigin="anonymous"
                            playsInline
                         />
                         <button onClick={() => handleDownloadVideo(generatedVideoUrl!)} className="mt-2 w-full py-2 bg-slate-200 text-slate-800 rounded-lg font-bold">تنزيل</button>
                    </div>
                )}
                 <button onClick={() => setStep(AppStep.LANDING)} className="w-full bg-slate-100 hover:bg-slate-200 py-3 rounded-xl text-slate-600 font-bold transition-all mt-4">عودة</button>
            </div>
        </div>
      </div>
    );
  }
  
  if (step === AppStep.PLAN_EXECUTION) {
      return (
          <div className={`min-h-screen text-white flex flex-col items-center py-10 px-4 bg-gradient-to-br ${COLORS.bgGradient}`} dir="rtl">
              <Header />
              <div className="max-w-3xl w-full text-center mt-20">
                  <div className="bg-white p-8 rounded-3xl shadow-xl mt-8 text-right border border-sky-100 text-slate-600">
                      <h2 className="text-2xl font-bold text-slate-800 mb-4">تنفيذ الخطة: يوم {selectedPlanDayIndex !== null ? generatedPlan?.schedule[selectedPlanDayIndex].day : ''}</h2>
                      
                      <div className="mb-6 bg-slate-50 p-4 rounded-xl">
                          <p className="font-bold text-slate-700">{productGenDescription}</p>
                          <button onClick={handleRegeneratePrompt} className="text-xs text-sky-600 mt-2 underline">توليد وصف جديد</button>
                      </div>
                      
                      {appMode === 'IMAGE' && (
                        <div className="mb-6 border-t border-slate-100 pt-4">
                            <label className="block text-slate-700 font-bold mb-2 text-sm">صورة المنتج (لهذا المنشور فقط)</label>
                            <div className="flex items-center gap-4">
                                <button onClick={() => planProductInputRef.current?.click()} className="px-4 py-2 bg-slate-100 text-slate-600 rounded-lg font-bold border hover:bg-slate-200 text-sm">
                                    {planProductImage ? 'تغيير الصورة' : 'رفع صورة منتج'}
                                </button>
                                {planProductImage ? (
                                    <div className="relative">
                                        <img src={planProductImage} className="h-12 w-12 object-cover rounded border" />
                                        <button onClick={() => setPlanProductImage(null)} className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs">x</button>
                                    </div>
                                ) : (
                                    <span className="text-xs text-slate-400">سيتم استخدام الصورة العامة إذا لم يتم الرفع</span>
                                )}
                                <input type="file" ref={planProductInputRef} onChange={(e) => handleFileUpload(e, 'planProductImage')} className="hidden" accept="image/*" />
                            </div>
                        </div>
                      )}

                      {appMode === 'IMAGE' ? (
                          <div className="space-y-4">
                              {generatedImages.length > 0 ? (
                                  // CAROUSEL VIEW
                                  <div className="space-y-4">
                                      <h3 className="text-lg font-bold text-slate-800">تم إنشاء 4 صور (Carousel)</h3>
                                      <div className="grid grid-cols-2 gap-2">
                                          {generatedImages.map((img, i) => (
                                              <img key={i} src={img} className="w-full rounded-lg border border-slate-200 shadow-sm" />
                                          ))}
                                      </div>
                                      <div className="flex gap-2 mt-4">
                                          <button onClick={handleSavePlanImage} className="flex-1 bg-green-500 text-white py-3 rounded-xl font-bold">اعتماد وحفظ</button>
                                          <button onClick={() => downloadAsZip(generatedImages, `carousel-day-${selectedPlanDayIndex! + 1}.zip`)} className="flex-1 bg-slate-200 text-slate-800 py-3 rounded-xl font-bold">تنزيل الكل (ZIP)</button>
                                          <button onClick={() => setGeneratedImages([])} className="flex-1 bg-red-100 text-red-600 py-3 rounded-xl font-bold">إلغاء</button>
                                      </div>
                                  </div>
                              ) : generatedImage ? (
                                  // SINGLE IMAGE VIEW
                                  <div className="relative">
                                      <img src={generatedImage} className="w-full rounded-xl shadow-lg" />
                                      <div className="flex gap-2 mt-4">
                                          <button onClick={handleSavePlanImage} className="flex-1 bg-green-500 text-white py-3 rounded-xl font-bold">اعتماد وحفظ</button>
                                          <button onClick={handleDownloadImage} className="flex-1 bg-slate-200 text-slate-800 py-3 rounded-xl font-bold">تنزيل</button>
                                          <button onClick={() => setGeneratedImage(null)} className="flex-1 bg-red-100 text-red-600 py-3 rounded-xl font-bold">إلغاء</button>
                                      </div>
                                  </div>
                              ) : (
                                  <button onClick={handleExecuteDayPlan} disabled={isGeneratingImage} className="w-full py-4 bg-sky-600 text-white rounded-xl font-bold text-xl flex items-center justify-center gap-2">
                                      {isGeneratingImage ? <><InfinityLoader /> {remainingSeconds}s</> : generatedPlan?.schedule[selectedPlanDayIndex!]?.type === 'CAROUSEL' ? '🎠 توليد الكاروسيل (4 صور)' : '🎨 توليد التصميم الآن'}
                                  </button>
                              )}
                          </div>
                      ) : (
                          // VIDEO VIEW
                          <div className="space-y-4">
                              {generatedVideoUrl ? (
                                  <div className="relative">
                                      <video 
                                        src={generatedVideoUrl} 
                                        controls 
                                        className="w-full rounded-xl shadow-lg bg-black aspect-[9/16]" 
                                        playsInline
                                      />
                                      <div className="flex gap-2 mt-4">
                                          <button onClick={handleSavePlanImage} className="flex-1 bg-green-500 text-white py-3 rounded-xl font-bold">اعتماد وحفظ</button>
                                          <button onClick={() => handleDownloadVideo(generatedVideoUrl!)} className="flex-1 bg-slate-200 text-slate-800 py-3 rounded-xl font-bold">تنزيل</button>
                                          <button onClick={() => setGeneratedVideoUrl(null)} className="flex-1 bg-red-100 text-red-600 py-3 rounded-xl font-bold">إلغاء</button>
                                      </div>
                                  </div>
                              ) : (
                                  <button onClick={handleGenerateVideo} disabled={isVideoGenerating} className="w-full py-4 bg-purple-600 text-white rounded-xl font-bold text-xl flex items-center justify-center gap-2">
                                      {isVideoGenerating ? <><InfinityLoader /> {remainingSeconds}s</> : '🎥 توليد الريلز الآن'}
                                  </button>
                              )}
                          </div>
                      )}
                      
                      <button onClick={() => setStep(AppStep.MARKETING_PLAN_RESULT)} className="mt-6 text-slate-400 w-full text-center">عودة للخطة</button>
                  </div>
              </div>
          </div>
      );
  }

  // Fallback Loading
  return <div className="min-h-screen flex items-center justify-center text-slate-500 bg-white">Loading...</div>;
}