"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase-client";
import { User } from "@supabase/supabase-js";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  LogOut, Download, Edit2, Check, X, Plus, Trash2, ChevronRight, Trophy,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMinutes } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { useInstallPrompt } from "@/hooks/useInstallPrompt";
import { IOS_INSTALL_HINT } from "../_components/InstallBanner";
import { StudySettings } from "./StudySettings";
import { NotificationSettings } from "./NotificationSettings";
import { AppearanceSettings } from "./AppearanceSettings";
import { QuickSetup } from "../dashboard/_components/QuickSetup";
import { ChallengeSetup } from "../dashboard/_components/ChallengeSetup";
import { useDashboard, createChallengeRequest } from "@/hooks/useDashboard";
import { studySetupPrefill } from "@/lib/study";
import { defaultActivityCategories, defaultCategoryHexColors } from "@/lib/constants";
import {
  getCategories, createCategory, updateCategory, deleteCategory,
  getGoals, createGoal,
  getDailyTargets, saveDailyTarget,
  getActiveChallenge, updateChallenge, abandonChallenge
} from "./actions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface Category {
  id?: number;
  name: string;
  color: string;
}

import type { ChallengeView } from "@/lib/types";

export default function SettingsPage() {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  
  // Categories state
  const [categories, setCategories] = useState<Category[]>([]);
  const [editingCategory, setEditingCategory] = useState<number | null>(null);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryColor, setNewCategoryColor] = useState("#808080");
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null);
  
  // Goals state
  const [goal, setGoal] = useState("");
  const [isEditingGoal, setIsEditingGoal] = useState(false);
  const [editedGoal, setEditedGoal] = useState("");
  
  // Targets state
  const [targets, setTargets] = useState<Record<string, number>>({});
  const [editingTarget, setEditingTarget] = useState<string | null>(null);
  const [editedHours, setEditedHours] = useState("");
  const [editedMinutes, setEditedMinutes] = useState("");
  
  // Challenge state
  const [challenge, setChallenge] = useState<ChallengeView | null>(null);
  const [showAbandonDialog, setShowAbandonDialog] = useState(false);
  const [isEditingChallengeName, setIsEditingChallengeName] = useState(false);
  const [editedChallengeName, setEditedChallengeName] = useState("");
  
  // Setup flows (Quick Setup first, "Advanced" opens the full wizard)
  const { data: dash, mutate: mutateDash } = useDashboard();
  const [quickMode, setQuickMode] = useState<"default" | "attach" | "new" | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const router = useRouter();
  const supabase = getSupabaseBrowserClient();
  const { toast } = useToast();
  const installer = useInstallPrompt();

  useEffect(() => {
    const loadData = async () => {
      setIsLoading(true);
      try {
        // Get user
        const { data: { user } } = await supabase.auth.getUser();
        setUser(user);

        // Load all data in parallel
        const [cats, goals, dailyTargets, activeChallenge] = await Promise.all([
          getCategories(),
          getGoals(),
          getDailyTargets(),
          getActiveChallenge()
        ]);

        // Process categories
        const defaultCats = defaultActivityCategories.map(name => ({
          name,
          color: defaultCategoryHexColors[name] || "#808080"
        }));
        
        if (cats && cats.length > 0) {
          // Merge with user's categories
          const catMap = new Map<string, Category>();
          defaultCats.forEach(c => catMap.set(c.name, c));
          cats.forEach((c: Category) => catMap.set(c.name, c));
          setCategories(Array.from(catMap.values()));
        } else {
          setCategories(defaultCats);
        }

        // Process goals
        if (goals && goals.length > 0) {
          setGoal(goals[0].content);
        }

        // Process targets
        if (dailyTargets && dailyTargets.length > 0) {
          const targetsMap: Record<string, number> = {};
          dailyTargets.forEach((t: any) => {
            targetsMap[t.category_name] = t.target_hours;
          });
          setTargets(targetsMap);
        }

        // Process challenge
        if (activeChallenge) {
          setChallenge(activeChallenge);
        }
      } catch (error) {
        console.error("Error loading data:", error);
      } finally {
        setIsLoading(false);
      }
    };

    loadData();
  }, [supabase]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push('/');
    router.refresh();
  };

  // ==================== GOAL HANDLERS ====================
  const handleSaveGoal = async () => {
    if (!editedGoal.trim()) return;
    
    const result = await createGoal(editedGoal);
    if (result.success) {
      setGoal(editedGoal);
      setIsEditingGoal(false);
      toast({ title: "Goal saved!", description: "Your big dream has been updated." });
    } else {
      toast({ title: "Error", description: result.error, variant: "destructive" });
    }
  };

  // ==================== TARGET HANDLERS ====================
  const handleSaveTarget = async (categoryName: string) => {
    const hours = editedHours === "" ? 0 : parseInt(editedHours) || 0;
    const minutes = editedMinutes === "" ? 0 : parseInt(editedMinutes) || 0;
    const totalHours = hours + (minutes / 60);

    if (totalHours < 0 || totalHours > 24) {
      toast({ title: "Invalid value", description: "Target must be between 0 and 24 hours.", variant: "destructive" });
      return;
    }

    const result = await saveDailyTarget(categoryName, totalHours);
    if (result.success) {
      setTargets(prev => ({ ...prev, [categoryName]: totalHours }));
      setEditingTarget(null);
      toast({ title: "Target saved!", description: `${categoryName} target updated.` });
    } else {
      toast({ title: "Error", description: result.error, variant: "destructive" });
    }
  };

  const startEditingTarget = (categoryName: string, currentValue: number) => {
    if (currentValue === 0) {
      setEditedHours("");
      setEditedMinutes("");
    } else {
      const hours = Math.floor(currentValue);
      const minutes = Math.round((currentValue - hours) * 60);
      setEditedHours(hours.toString());
      setEditedMinutes(minutes.toString());
    }
    setEditingTarget(categoryName);
  };

  // ==================== CATEGORY HANDLERS ====================
  const handleAddCategory = async () => {
    if (!newCategoryName.trim()) return;
    
    const result = await createCategory(newCategoryName, newCategoryColor);
    if (result.success) {
      setCategories(prev => [...prev, { ...result.data, name: newCategoryName, color: newCategoryColor }]);
      setNewCategoryName("");
      setNewCategoryColor("#808080");
      setShowAddCategory(false);
      toast({ title: "Category added!", description: `${newCategoryName} has been created.` });
    } else {
      toast({ title: "Error", description: result.error, variant: "destructive" });
    }
  };

  const handleDeleteCategory = async () => {
    if (!categoryToDelete?.id) return;
    
    const result = await deleteCategory(categoryToDelete.id);
    if (result.success) {
      setCategories(prev => prev.filter(c => c.id !== categoryToDelete.id));
      setCategoryToDelete(null);
      toast({ title: "Category deleted", description: `${categoryToDelete.name} has been removed.` });
    } else {
      toast({ title: "Error", description: result.error, variant: "destructive" });
    }
  };

  // ==================== CHALLENGE HANDLERS ====================
  const handleSaveChallengeName = async () => {
    if (!challenge || !editedChallengeName.trim()) return;
    
    const result = await updateChallenge(challenge.id, { name: editedChallengeName });
    if (result.success) {
      setChallenge(prev => prev ? { ...prev, name: editedChallengeName } : null);
      setIsEditingChallengeName(false);
      toast({ title: "Challenge updated!", description: "Name has been changed." });
    } else {
      toast({ title: "Error", description: result.error, variant: "destructive" });
    }
  };

  const handleAbandonChallenge = async () => {
    if (!challenge) return;
    
    const result = await abandonChallenge(challenge.id);
    if (result.success) {
      setChallenge(null);
      setShowAbandonDialog(false);
      toast({ title: "Challenge ended", description: "Your challenge has been abandoned." });
    } else {
      toast({ title: "Error", description: result.error, variant: "destructive" });
    }
  };

  // ==================== SETUP FLOWS ====================
  const studyAvailable = dash?.study_available ?? false;
  /** Start a new sprint: Quick Setup when the study tables exist, else straight to the full wizard. */
  const openNewSprint = () => (studyAvailable ? setQuickMode("new") : setShowAdvanced(true));
  const openProfileSetup = () => setQuickMode(challenge && challenge.state === "active" ? "attach" : "default");

  const refreshAfterSetup = async () => {
    const [active] = await Promise.all([getActiveChallenge(), mutateDash()]);
    setChallenge(active ?? null);
  };

  const displayName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'You';
  const avatar = user?.user_metadata?.avatar_url || user?.user_metadata?.picture;

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-6 px-4 pb-8 pt-6 md:pt-10" aria-busy="true" aria-label="Loading settings">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-20 rounded-2xl" />
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-7 px-4 pb-10 pt-6 md:pt-10">
      <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-ink">Settings</h1>

      {/* Profile */}
      <Group>
        <div className="flex items-center gap-4 p-4">
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatar} alt="" width={56} height={56} className="h-14 w-14 rounded-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-raised text-xl font-extrabold text-accent-text">
              {displayName.charAt(0).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-lg font-bold text-ink">{displayName}</p>
            <p className="truncate text-sm text-ink-muted">{user?.email}</p>
          </div>
        </div>
      </Group>

      <StudySettings onSetupProfile={openProfileSetup} />

      <NotificationSettings />

      <AppearanceSettings />

      {/* 100-day sprint */}
      <section aria-labelledby="sprint-h">
        <GroupTitle id="sprint-h">100-day sprint</GroupTitle>
        {challenge ? (
          <Group>
            <div className="p-4">
              <p className="text-sm text-ink-muted">
                {challenge.state === "completed"
                  ? `Complete: all ${challenge.duration_days} days`
                  : `Day ${challenge.progress.dayNumber} of ${challenge.duration_days}`}
              </p>
              {isEditingChallengeName ? (
                <div className="mt-2 flex gap-2">
                  <Input aria-label="Sprint name" value={editedChallengeName} onChange={(e) => setEditedChallengeName(e.target.value)} autoFocus />
                  <Button size="icon" onClick={handleSaveChallengeName} aria-label="Save name"><Check /></Button>
                  <Button size="icon" variant="secondary" onClick={() => setIsEditingChallengeName(false)} aria-label="Cancel"><X /></Button>
                </div>
              ) : (
                <div className="mt-1 flex items-center justify-between gap-2">
                  <p className="truncate text-lg font-bold text-ink">{challenge.name}</p>
                  <Button size="icon" variant="ghost" aria-label="Rename sprint" onClick={() => { setEditedChallengeName(challenge.name); setIsEditingChallengeName(true); }}>
                    <Edit2 />
                  </Button>
                </div>
              )}
              <p className="tnum mt-1 text-sm text-ink-muted">
                {new Date(challenge.start_date).toLocaleDateString()} to {new Date(challenge.end_date).toLocaleDateString()}
              </p>
            </div>
            {challenge.commitments?.map((c: any, idx: number) => (
              <Row key={idx} label={c.habit} value={`${c.target === 'complete' ? 'Daily' : c.target} ${c.target === 'complete' ? '' : (c.unit || '')} ${c.target === 'complete' ? '' : c.frequency}`.trim()} />
            ))}
            <button onClick={openNewSprint} className="flex min-h-[52px] w-full items-center justify-between px-4 text-left text-[15px] font-medium text-ink hover:bg-wash/[0.03]">
              Start a new sprint
              <ChevronRight className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            </button>
            <button onClick={() => setShowAbandonDialog(true)} className="flex min-h-[52px] w-full items-center px-4 text-left text-[15px] font-medium text-warning hover:bg-wash/[0.03]">
              End this sprint
            </button>
          </Group>
        ) : (
          <Group>
            <div className="flex flex-col items-start gap-3 p-4">
              <p className="text-[15px] text-ink-muted">No sprint running. Pick a daily study target and fill 100 squares.</p>
              <Button onClick={openNewSprint}><Trophy aria-hidden="true" />Start a 100-day sprint</Button>
            </div>
          </Group>
        )}
      </section>

      {/* Goal */}
      <section aria-labelledby="goal-h">
        <GroupTitle id="goal-h">Your big goal</GroupTitle>
        <Group>
          {isEditingGoal ? (
            <div className="space-y-3 p-4">
              <Input aria-label="Your big goal" value={editedGoal} onChange={(e) => setEditedGoal(e.target.value)} placeholder="e.g. Get into Dhaka University" autoFocus />
              <div className="flex gap-2">
                <Button onClick={handleSaveGoal} className="flex-1"><Check aria-hidden="true" />Save</Button>
                <Button onClick={() => setIsEditingGoal(false)} variant="secondary" className="flex-1">Cancel</Button>
              </div>
            </div>
          ) : (
            <button onClick={() => { setEditedGoal(goal); setIsEditingGoal(true); }} className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-wash/[0.03]">
              <span className={`text-[15px] ${goal ? "font-medium text-ink" : "text-ink-muted"}`}>{goal || "Add the goal you are studying for"}</span>
              <Edit2 className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            </button>
          )}
        </Group>
      </section>

      {/* Daily targets */}
      <section id="targets" aria-labelledby="targets-h" className="scroll-mt-6">
        <GroupTitle id="targets-h">Daily targets</GroupTitle>
        <Group>
          {categories.map((cat) => {
            const isEditing = editingTarget === cat.name;
            const currentValue = targets[cat.name] || 0;
            return (
              <div key={cat.name}>
                <button
                  onClick={() => (isEditing ? handleSaveTarget(cat.name) : startEditingTarget(cat.name, currentValue))}
                  className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 text-left hover:bg-wash/[0.03]"
                  aria-expanded={isEditing}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: cat.color }} aria-hidden="true" />
                    <span className="truncate text-[15px] font-medium text-ink">{cat.name}</span>
                  </span>
                  <span className="tnum shrink-0 text-[15px] text-ink-muted">
                    {isEditing ? "Save" : currentValue > 0 ? formatMinutes(currentValue * 60) : "Not set"}
                  </span>
                </button>
                {isEditing && (
                  <div className="flex items-center gap-2 px-4 pb-4">
                    <Input type="number" inputMode="numeric" min="0" max="24" aria-label={`${cat.name} hours`} value={editedHours} onChange={(e) => setEditedHours(e.target.value)} className="text-center" autoFocus />
                    <span className="text-sm text-ink-muted">h</span>
                    <Input type="number" inputMode="numeric" min="0" max="59" aria-label={`${cat.name} minutes`} value={editedMinutes} onChange={(e) => setEditedMinutes(e.target.value)} className="text-center" />
                    <span className="text-sm text-ink-muted">min</span>
                  </div>
                )}
              </div>
            );
          })}
        </Group>
      </section>

      {/* Subjects / categories */}
      <section aria-labelledby="subjects-h">
        <GroupTitle id="subjects-h">Subjects</GroupTitle>
        <Group>
          {categories.map((cat) => (
            <div key={cat.name} className="flex min-h-[52px] items-center justify-between gap-3 pl-4 pr-1">
              <span className="flex min-w-0 items-center gap-3">
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: cat.color }} aria-hidden="true" />
                <span className="truncate text-[15px] text-ink">{cat.name}</span>
              </span>
              {cat.id && (
                <Button size="icon" variant="ghost" className="hover:text-warning" aria-label={`Delete ${cat.name}`} onClick={() => setCategoryToDelete(cat)}>
                  <Trash2 />
                </Button>
              )}
            </div>
          ))}
          {showAddCategory ? (
            <div className="space-y-3 p-4">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label htmlFor="new-cat" className="mb-1 block text-sm text-ink-muted">Name</label>
                  <Input id="new-cat" value={newCategoryName} onChange={(e) => setNewCategoryName(e.target.value)} placeholder="e.g. Chemistry" autoFocus />
                </div>
                <div>
                  <label htmlFor="new-cat-color" className="mb-1 block text-sm text-ink-muted">Colour</label>
                  <input id="new-cat-color" type="color" value={newCategoryColor} onChange={(e) => setNewCategoryColor(e.target.value)} className="h-12 w-14 cursor-pointer rounded-xl bg-raised p-1" />
                </div>
              </div>
              <div className="flex gap-2">
                <Button onClick={handleAddCategory} className="flex-1">Add subject</Button>
                <Button variant="secondary" onClick={() => setShowAddCategory(false)} className="flex-1">Cancel</Button>
              </div>
            </div>
          ) : (
            <button onClick={() => setShowAddCategory(true)} className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-semibold text-accent-text hover:bg-wash/[0.03]">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add a subject
            </button>
          )}
        </Group>
      </section>

      {/* Account */}
      <Group>
        {installer.canInstall && (
          <button
            onClick={async () => {
              const shown = await installer.install();
              if (!shown) toast({ title: "Install Progressly", description: IOS_INSTALL_HINT });
            }}
            className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-semibold text-ink hover:bg-wash/[0.03]"
          >
            <Download className="h-4 w-4 text-accent-text" aria-hidden="true" />
            Install app
          </button>
        )}
        <button onClick={handleLogout} className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-semibold text-warning hover:bg-wash/[0.03]">
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Log out
        </button>
      </Group>

      <QuickSetup
        open={quickMode !== null}
        onOpenChange={(o) => !o && setQuickMode(null)}
        mode={quickMode ?? "default"}
        displayName={dash?.study?.profile.display_name || displayName.split(" ")[0]}
        initial={studySetupPrefill(dash?.challenge ?? null, dash?.categories ?? [], dash?.effective_date ?? "", dash?.study?.profile)}
        onDone={async () => {
          setQuickMode(null);
          await refreshAfterSetup();
          toast({ title: "Saved", description: "Your study setup is ready." });
        }}
        onAdvanced={() => {
          setQuickMode(null);
          setShowAdvanced(true);
        }}
      />

      <ChallengeSetup
        isOpen={showAdvanced}
        onClose={() => setShowAdvanced(false)}
        onComplete={async (input) => {
          await createChallengeRequest(input);
          setShowAdvanced(false);
          await refreshAfterSetup();
        }}
        categories={dash?.categories ?? []}
      />

      <AlertDialog open={!!categoryToDelete} onOpenChange={() => setCategoryToDelete(null)}>
        <AlertDialogContent className="border-0 bg-raised text-ink">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this subject?</AlertDialogTitle>
            <AlertDialogDescription className="text-ink-muted">
              &quot;{categoryToDelete?.name}&quot; will be removed. Sessions logged under it stay, but lose their subject.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteCategory}>Delete subject</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={showAbandonDialog} onOpenChange={setShowAbandonDialog}>
        <AlertDialogContent className="border-0 bg-raised text-ink">
          <AlertDialogHeader>
            <AlertDialogTitle>End this sprint?</AlertDialogTitle>
            <AlertDialogDescription className="text-ink-muted">
              Your progress is kept, but the sprint is marked as ended. You can't undo this.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep going</AlertDialogCancel>
            <AlertDialogAction onClick={handleAbandonChallenge}>End sprint</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** iOS-style grouped list: one rounded surface, hairline dividers between rows. */
function Group({ children }: { children: React.ReactNode }) {
  return <div className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-[inset_0_0_0_1px_var(--line)]">{children}</div>;
}

function GroupTitle({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="mb-2 px-1 text-sm font-semibold text-ink-muted">
      {children}
    </h2>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-h-[48px] items-center justify-between gap-3 px-4 py-2">
      <span className="text-[15px] text-ink">{label}</span>
      <span className="text-right text-[15px] text-ink-muted">{value}</span>
    </div>
  );
}
