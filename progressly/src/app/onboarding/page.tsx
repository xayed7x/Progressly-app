"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useRouter } from "next/navigation";
import { createChallengeRequest } from "@/hooks/useDashboard";
import { getSupabaseBrowserClient } from "@/lib/supabase-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, ArrowRight, Check, Target, Clock, Sparkles, X, Plus, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { createGoal, saveDailyTarget, getCategories } from "@/app/settings/actions";
import { defaultActivityCategories, defaultCategoryHexColors } from "@/lib/constants";
import { 
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Step = 1 | 2 | 3;

export default function OnboardingPage() {
  const [step, setStep] = useState<Step>(1);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [loadingMessage, setLoadingMessage] = useState("");
  const [goal, setGoal] = useState("");
  const [categories, setCategories] = useState<any[]>([]);
  const [targets, setTargets] = useState<Record<string, { hours: string; minutes: string }>>({});
  
  // Challenge creation state
  const [challengeName, setChallengeName] = useState("");
  const [challengeDuration, setChallengeDuration] = useState(100);
  const [commitments, setCommitments] = useState<any[]>([]);
  const [showAddCommitment, setShowAddCommitment] = useState(false);
  const [newCommitment, setNewCommitment] = useState({ habit: '', category: '', unit: 'hours', target: 1 });
  const [isCreatingChallenge, setIsCreatingChallenge] = useState(false);
  
  const router = useRouter();
  const supabase = getSupabaseBrowserClient();
  const { toast } = useToast();

  // Check session on mount
  useEffect(() => {
    const checkSession = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        router.replace("/");
      }
    };
    checkSession();
  }, [router, supabase]);

  // Fetch categories on mount
  useEffect(() => {
    const fetchCategories = async () => {
      const cats = await getCategories();
      if (cats && cats.length > 0) {
        setCategories(cats);
      } else {
        const defaults = defaultActivityCategories.map(name => ({
          name,
          color: defaultCategoryHexColors[name] || "#808080"
        }));
        setCategories(defaults);
      }
    };
    fetchCategories();
  }, []);

  const updateTargetHours = (categoryName: string, hours: string) => {
    setTargets(prev => ({
      ...prev,
      [categoryName]: {
        hours,
        minutes: prev[categoryName]?.minutes || "0"
      }
    }));
  };

  const updateTargetMinutes = (categoryName: string, minutes: string) => {
    setTargets(prev => ({
      ...prev,
      [categoryName]: {
        hours: prev[categoryName]?.hours || "0",
        minutes
      }
    }));
  };

  const handleStep1Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal.trim()) return;

    setIsLoading(true);
    try {
      const result = await createGoal(goal);
      
      if (!result.success) {
        throw new Error(result.error);
      }
      
      setStep(2);
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleStep2Submit = async () => {
    setIsLoading(true);
    setLoadingProgress(0);
    setLoadingMessage("Saving your targets...");
    
    try {
      const totalCategories = categories.filter(cat => {
        const targetData = targets[cat.name];
        const hours = parseInt(targetData?.hours || "0");
        const minutes = parseInt(targetData?.minutes || "0");
        return (hours + (minutes / 60)) > 0;
      }).length;

      let savedCount = 0;

      // Convert hours/minutes to decimal hours and save
      for (const cat of categories) {
        const targetData = targets[cat.name];
        const hours = parseInt(targetData?.hours || "0");
        const minutes = parseInt(targetData?.minutes || "0");
        const totalHours = hours + (minutes / 60);
        
        if (totalHours > 0) {
          const result = await saveDailyTarget(cat.name, totalHours);
          if (!result.success) {
            throw new Error(result.error);
          }
          savedCount++;
          setLoadingProgress((savedCount / totalCategories) * 100);
        }
      }

      // Move to challenge creation step
      setIsLoading(false);
      setStep(3);
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
      setIsLoading(false);
      setLoadingProgress(0);
      setLoadingMessage("");
    }
  };

  const handleSkipChallenge = () => {
    toast({
      title: "Setup Complete!",
      description: "Welcome to Progressly. You can create a challenge anytime from settings!",
    });
    router.push("/dashboard");
  };

  const handleCreateChallenge = async () => {
    if (!challengeName.trim() || commitments.length === 0) return;
    
    setIsCreatingChallenge(true);
    try {
      // The server computes start/end dates in the user's timezone.
      await createChallengeRequest({
        name: challengeName,
        duration_days: challengeDuration,
        commitments,
      });
      
      toast({
        title: "Challenge Created!",
        description: "Let's start your transformation journey!",
      });
      
      router.push("/dashboard");
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to create challenge",
        variant: "destructive",
      });
    } finally {
      setIsCreatingChallenge(false);
    }
  };

  const handleAddCommitment = () => {
    if (!newCommitment.habit || !newCommitment.category) return;
    
    setCommitments([...commitments, {
      id: Date.now().toString(),
      habit: newCommitment.habit,
      category: newCommitment.category,
      target: newCommitment.unit === 'complete' ? 'complete' : newCommitment.target,
      unit: newCommitment.unit === 'complete' ? null : newCommitment.unit,
      frequency: 'daily'
    }]);
    setNewCommitment({ habit: '', category: '', unit: 'hours', target: 1 });
    setShowAddCommitment(false);
  };

  const handleRemoveCommitment = (id: string) => {
    setCommitments(commitments.filter(c => c.id !== id));
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-5 py-8 text-ink">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
            <h1 className="mb-1 text-[28px] font-extrabold leading-tight tracking-tight">Let's set up your sprint</h1>
            <p className="mb-5 text-sm text-ink-muted">Step {step} of 3</p>
            <div className="mb-6 flex justify-center gap-2" role="progressbar" aria-valuemin={1} aria-valuemax={3} aria-valuenow={step} aria-label="Setup progress">
                <div className={`h-1.5 w-12 rounded-full transition-colors ${step >= 1 ? 'bg-accent' : 'bg-white/10'}`} />
                <div className={`h-1.5 w-12 rounded-full transition-colors ${step >= 2 ? 'bg-accent' : 'bg-white/10'}`} />
                <div className={`h-1.5 w-12 rounded-full transition-colors ${step >= 3 ? 'bg-accent' : 'bg-white/10'}`} />
            </div>
        </div>

        <AnimatePresence mode="wait">
          {step === 1 && (
            <motion.div
              key="step1"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="rounded-3xl bg-surface p-6 shadow-[inset_0_0_0_1px_var(--line)]"
            >
              <div className="mb-6 text-center">
                <div className="w-14 h-14 bg-raised rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <Target className="w-7 h-7 text-accent" />
                </div>
                <h2 className="text-2xl font-extrabold mb-2">What are you studying for?</h2>
                <p className="text-ink-muted">Your one big goal. The coach keeps it in mind.</p>
              </div>

              <form onSubmit={handleStep1Submit} className="space-y-6">
                <div className="space-y-2">
                  <Label htmlFor="goal" className="text-ink-muted">My main goal</Label>
                  <Input
                    id="goal"
                    value={goal}
                    onChange={(e) => setGoal(e.target.value)}
                    placeholder="e.g. Get into a medical college"
                    className="h-14 text-lg"
                    autoFocus
                  />
                </div>

                <Button
                  type="submit"
                  disabled={isLoading || !goal.trim()}
                  size="lg" className="w-full"
                >
                  {isLoading ? <Loader2 className="animate-spin" /> : (
                    <span className="flex items-center gap-2">
                        Continue <ArrowRight className="w-5 h-5" />
                    </span>
                  )}
                </Button>
              </form>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key="step2"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="rounded-3xl bg-surface p-6 shadow-[inset_0_0_0_1px_var(--line)]"
            >
              <div className="mb-6 text-center">
                <div className="w-14 h-14 bg-raised rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <Clock className="w-7 h-7 text-accent" />
                </div>
                <h2 className="text-2xl font-extrabold mb-2">Daily targets</h2>
                <p className="text-ink-muted">How long will you spend on each subject per day? Leave the rest at 0.</p>
              </div>

              <div className="space-y-3 mb-8">
                {categories.map((cat) => {
                  const targetData = targets[cat.name] || { hours: "0", minutes: "0" };
                  
                  return (
                    <div
                      key={cat.name}
                      className="bg-raised/60 p-4 rounded-2xl"
                    >
                      {/* First row: Category name */}
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-3">
                          <div
                            className="w-3 h-3 rounded-full flex-shrink-0"
                            style={{ backgroundColor: cat.color || '#fff' }}
                          />
                          <span className="font-medium text-white text-lg">{cat.name}</span>
                        </div>
                      </div>

                      {/* Second row: Hours and Minutes inputs */}
                      <div className="flex items-center gap-2">
                        {/* Hours box */}
                        <div className="flex-1 flex items-center gap-2">
                          <Input
                            type="number"
                            min="0"
                            max="24"
                            value={targetData.hours}
                            onChange={(e) => updateTargetHours(cat.name, e.target.value)}
                            className="flex-1 text-center text-lg [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            placeholder="0"
                          />
                          <span className="text-sm text-ink-muted">hrs</span>
                        </div>
                        
                        {/* Minutes box */}
                        <div className="flex-1 flex items-center gap-2">
                          <Input
                            type="number"
                            min="0"
                            max="59"
                            value={targetData.minutes}
                            onChange={(e) => updateTargetMinutes(cat.name, e.target.value)}
                            className="flex-1 text-center text-lg [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            placeholder="0"
                          />
                          <span className="text-sm text-ink-muted">min</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="relative">
                <Button
                  onClick={handleStep2Submit}
                  disabled={isLoading}
                  size="lg" className="w-full"
                >
                  {!isLoading ? (
                    <span className="flex items-center gap-2">
                      Continue <ArrowRight className="w-5 h-5" />
                    </span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <Loader2 className="w-5 h-5 animate-spin" />
                      {loadingMessage}
                    </span>
                  )}
                </Button>

                {/* Progress bar */}
                {isLoading && (
                  <div className="mt-4 space-y-2">
                    <div className="w-full bg-raised rounded-full h-2 overflow-hidden">
                      <motion.div
                        className="h-full bg-accent"
                        initial={{ width: "0%" }}
                        animate={{ width: `${loadingProgress}%` }}
                        transition={{ duration: 0.3 }}
                      />
                    </div>
                    <p className="text-center text-sm text-ink-muted">
                      {Math.round(loadingProgress)}% complete
                    </p>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {step === 3 && (
            <motion.div
              key="step3"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="rounded-3xl bg-surface p-6 shadow-[inset_0_0_0_1px_var(--line)]"
            >
              <div className="mb-6 text-center">
                <div className="w-14 h-14 bg-raised rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <Sparkles className="w-7 h-7 text-accent" />
                </div>
                <h2 className="text-2xl font-extrabold mb-2">Start your 100-day sprint</h2>
                <p className="text-ink-muted">Pick the habits to hit every day. You can also skip this and start later from Home.</p>
              </div>

              {/* Challenge Setup Form */}
              <div className="space-y-4 mb-6">
                <div className="space-y-2">
                  <Label htmlFor="challengeName" className="text-ink/80">Challenge Name</Label>
                  <Input
                    id="challengeName"
                    placeholder="e.g. HSC 2027 sprint"
                    value={challengeName}
                    onChange={(e) => setChallengeName(e.target.value)}
                    
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-ink/80">Duration</Label>
                  <Select 
                    value={challengeDuration.toString()} 
                    onValueChange={(v) => setChallengeDuration(parseInt(v))}
                  >
                    <SelectTrigger >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="z-[200]">
                      <SelectItem value="30">30 Days - Starter</SelectItem>
                      <SelectItem value="66">66 Days - Habit Formation</SelectItem>
                      <SelectItem value="100">100 Days - Full Transformation</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-ink/80">Commitments</Label>
                    <Button 
                      variant="ghost" 
                      size="sm"
                      onClick={() => setShowAddCommitment(true)}
                      className="text-accent"
                    >
                      <Plus className="w-4 h-4 mr-1" /> Add
                    </Button>
                  </div>
                  
                  {commitments.length === 0 ? (
                    <p className="text-sm text-ink-muted text-center py-4 rounded-2xl bg-raised/40">
                      Add one daily habit to track, like 3 hours of Study
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {commitments.map((c) => (
                        <div key={c.id} className="flex items-center justify-between p-3 bg-raised/60 rounded-2xl">
                          <div>
                            <p className="text-white font-medium">{c.habit}</p>
                            <p className="text-xs text-ink-muted">{c.category}</p>
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleRemoveCommitment(c.id)}
                            className="text-ink-muted hover:text-warning"
                          >
                            <X className="w-4 h-4" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Add Commitment Form */}
                {showAddCommitment && (
                  <div className="rounded-2xl p-4 space-y-3 bg-raised/60">
                    <div className="space-y-2">
                      <Label className="text-ink-muted text-sm">Habit Name</Label>
                      <Input
                        placeholder="e.g. Physics revision"
                        value={newCommitment.habit}
                        onChange={(e) => setNewCommitment({...newCommitment, habit: e.target.value})}
                        className=""
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-ink-muted text-sm">Category</Label>
                      <Select
                        value={newCommitment.category}
                        onValueChange={(v) => setNewCommitment({...newCommitment, category: v})}
                      >
                        <SelectTrigger className="">
                          <SelectValue placeholder="Select category" />
                        </SelectTrigger>
                        <SelectContent className="z-[200]">
                          {categories.map(cat => (
                            <SelectItem key={cat.id || cat.name} value={cat.name}>
                              {cat.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex gap-2">
                      <Button 
                        variant="secondary" size="sm" onClick={() => setShowAddCommitment(false)}
                      >
                        Cancel
                      </Button>
                      <Button 
                        size="sm"
                        onClick={handleAddCommitment}
                        
                      >
                        Add
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="space-y-3">
                <Button
                  onClick={handleCreateChallenge}
                  disabled={isCreatingChallenge || !challengeName.trim() || commitments.length === 0}
                  size="lg" className="w-full"
                >
                  {isCreatingChallenge ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <span className="flex items-center gap-2">
                      Start Challenge <Sparkles className="w-4 h-4" />
                    </span>
                  )}
                </Button>
                
                <Button
                  variant="ghost"
                  onClick={handleSkipChallenge}
                  className="w-full text-ink-muted hover:text-ink"
                >
                  Skip for now
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
