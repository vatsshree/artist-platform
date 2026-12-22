"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createBattle, listBattleTopics } from "@/services/api";
import type {
  Battle,
  BattleCategory,
  CompetitionFormat,
  CreateBattleRequest,
  BattleTopicMode,
  BattleDurationMinutes,
} from "@/types/arena";

interface CreateBattleFormProps {
  token: string;
  onCreated: (battle: Battle) => void;
  onCancel: () => void;
}

export function CreateBattleForm({
  token,
  onCreated,
  onCancel,
}: CreateBattleFormProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [topicMode, setTopicMode] = useState<BattleTopicMode>("CUSTOM");
  const [topics, setTopics] = useState<string[]>([]);
  const [isLoadingTopics, setIsLoadingTopics] = useState(true);
  const [topicsError, setTopicsError] = useState<string | null>(null);
  const [existingTopic, setExistingTopic] = useState("");
  const [category, setCategory] = useState<BattleCategory>("HAND_DRAWN");
  const [durationMinutes, setDurationMinutes] =
    useState<CreateBattleRequest["durationMinutes"]>(15);
  const [competitionFormat, setCompetitionFormat] =
    useState<CompetitionFormat>("CAMERA");
  const [entryRequirements, setEntryRequirements] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    listBattleTopics()
      .then((availableTopics) => {
        if (active) {
          setTopics(availableTopics);
          setExistingTopic(availableTopics[0] ?? "");
        }
      })
      .catch((topicError: unknown) => {
        if (active) {
          setTopicsError(
            topicError instanceof Error
              ? topicError.message
              : "Could not load saved topics.",
          );
        }
      })
      .finally(() => {
        if (active) setIsLoadingTopics(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (topicMode === "CUSTOM" && !description.trim()) {
      setError("Enter a custom battle topic.");
      return;
    }
    if (topicMode === "EXISTING" && !existingTopic) {
      setError("Choose a saved battle topic.");
      return;
    }
    if (topics.length === 0 && !isLoadingTopics && topicMode !== "CUSTOM") {
      setError("There are no saved topics available. Choose a custom topic instead.");
      return;
    }
    setIsSubmitting(true);

    const request: CreateBattleRequest = {
      title: title.trim(),
      topicMode,
      ...(topicMode === "CUSTOM"
        ? { description: description.trim() }
        : topicMode === "EXISTING"
          ? { existingTopic }
          : {}),
      category,
      durationMinutes,
      competitionFormat,
      entryRequirements: entryRequirements.trim() || undefined,
    };

    try {
      const battle = await createBattle(token, request);
      onCreated(battle);
    } catch (submitError: unknown) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Could not create the battle. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-sm border border-ember bg-white p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Create a global battle</h2>
          <p className="mt-2 text-sm leading-6 text-stone-600">
            Set up an open challenge for another artist to accept.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-600 hover:bg-stone-50"
        >
          Close
        </button>
      </div>

      <fieldset className="mt-6">
        <legend className="mb-2 text-sm font-bold">Battle type</legend>
        <div className="grid gap-3">
          <label className="rounded-sm border border-ember bg-orange-50 p-4">
            <input type="radio" name="battleType" checked readOnly className="mr-2 accent-orange-600" />
            <span className="font-bold">Global public battle</span>
            <span className="mt-1 block pl-6 text-sm text-black/55">
              Public and available for another artist to accept.
            </span>
          </label>
        </div>
      </fieldset>

      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        <label className="sm:col-span-2">
          <span className="mb-2 block text-sm font-bold">Battle title</span>
          <input
            required
            minLength={3}
            maxLength={120}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="w-full rounded-sm border border-stone-300 bg-slate-50 px-3 py-2.5 outline-none focus:border-ember"
            placeholder="Give your challenge a title"
          />
        </label>

        <fieldset className="sm:col-span-2">
          <legend className="mb-2 text-sm font-bold">Battle topic</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {([
              ["CUSTOM", "Custom topic"],
              ["EXISTING", "Choose saved topic"],
              ["RANDOM", "Random saved topic"],
            ] as const).map(([mode, label]) => {
              const unavailable =
                mode !== "CUSTOM" &&
                !isLoadingTopics &&
                topics.length === 0;
              return (
                <label
                  key={mode}
                  className={`rounded-sm border p-3 ${
                    topicMode === mode
                      ? "border-ember bg-orange-50"
                      : "border-stone-200"
                  } ${unavailable ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
                >
                  <input
                    type="radio"
                    name="topicMode"
                    value={mode}
                    checked={topicMode === mode}
                    disabled={unavailable}
                    onChange={() => setTopicMode(mode)}
                    className="mr-2 accent-orange-600"
                  />
                  <span className="text-sm font-bold">{label}</span>
                </label>
              );
            })}
          </div>

          {topicMode === "CUSTOM" && (
            <label className="mt-4 block">
              <span className="mb-2 block text-sm font-semibold">Describe what artists will create</span>
              <textarea
                required
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={3}
                maxLength={2000}
                className="w-full resize-y rounded-sm border border-stone-300 bg-slate-50 px-3 py-2.5 outline-none focus:border-ember"
                placeholder="Enter a custom topic or challenge"
              />
            </label>
          )}

          {topicMode === "EXISTING" && (
            <label className="mt-4 block">
              <span className="mb-2 block text-sm font-semibold">Saved topic</span>
              <select
                required
                value={existingTopic}
                onChange={(event) => setExistingTopic(event.target.value)}
                disabled={isLoadingTopics || topics.length === 0}
                className="w-full rounded-sm border border-stone-300 bg-slate-50 px-3 py-2.5 outline-none focus:border-ember disabled:opacity-60"
              >
                {topics.map((topic) => (
                  <option key={topic} value={topic}>
                    {topic}
                  </option>
                ))}
              </select>
            </label>
          )}

          {topicMode === "RANDOM" && (
            <p className="mt-4 rounded-sm bg-stone-50 px-3 py-2.5 text-sm text-stone-600">
              The backend will choose and save one available topic when you publish.
            </p>
          )}

          {isLoadingTopics && (
            <p className="mt-3 text-sm text-stone-500">Loading saved topics…</p>
          )}
          {topicsError && (
            <p role="status" className="mt-3 text-sm text-amber-800">
              Saved topics could not be loaded: {topicsError} Custom topics remain available.
            </p>
          )}
          {!isLoadingTopics && !topicsError && topics.length === 0 && (
            <p className="mt-3 text-sm text-stone-600">
              No saved topics yet. Add a custom topic to create the battle.
            </p>
          )}
        </fieldset>

        <label>
          <span className="mb-2 block text-sm font-bold">Art category</span>
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value as BattleCategory)}
            className="w-full rounded-sm border border-stone-300 bg-slate-50 px-3 py-2.5 outline-none focus:border-ember"
          >
            <option value="HAND_DRAWN">Hand drawn</option>
            <option value="DIGITAL_ART">Digital art</option>
          </select>
        </label>

        <label>
          <span className="mb-2 block text-sm font-bold">Duration</span>
          <select
            value={durationMinutes}
            onChange={(event) =>
              setDurationMinutes(Number(event.target.value) as BattleDurationMinutes)
            }
            className="w-full rounded-sm border border-stone-300 bg-slate-50 px-3 py-2.5 outline-none focus:border-ember"
          >
            <option value={5}>5 minutes</option>
            <option value={10}>10 minutes</option>
            <option value={15}>15 minutes</option>
            <option value={20}>20 minutes</option>
            <option value={25}>25 minutes</option>
            <option value={30}>30 minutes</option>
          </select>
        </label>

        <label>
          <span className="mb-2 block text-sm font-bold">Competition format</span>
          <select
            value={competitionFormat}
            onChange={(event) =>
              setCompetitionFormat(event.target.value as CompetitionFormat)
            }
            className="w-full rounded-sm border border-stone-300 bg-slate-50 px-3 py-2.5 outline-none focus:border-ember"
          >
            <option value="CAMERA">Camera</option>
            <option value="SCREEN_SHARE">Screen sharing</option>
          </select>
        </label>

        <label>
          <span className="mb-2 block text-sm font-bold">Entry requirements (optional)</span>
          <input
            value={entryRequirements}
            onChange={(event) => setEntryRequirements(event.target.value)}
            maxLength={2000}
            className="w-full rounded-sm border border-stone-300 bg-slate-50 px-3 py-2.5 outline-none focus:border-ember"
            placeholder="Materials, tools, or other requirements"
          />
        </label>
      </div>

      {error && (
        <p role="alert" className="mt-5 rounded-sm border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={isSubmitting}
        className="mt-6 rounded-full bg-ember px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isSubmitting ? "Publishing..." : "Publish global battle"}
      </button>
    </form>
  );
}
