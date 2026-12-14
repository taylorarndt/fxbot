import { useEffect, useRef, useState } from "react";
import type { Plugin, PluginRequest, Profile } from "@fxbot/sdk/client";
import { Button } from "@/components/ui/button";
import { client } from "./client.ts";
import { EntryDialog } from "./mcp-add.tsx";
import { PluginDialog } from "./packages.tsx";
import { loadPlugins } from "./plugins.tsx";
import { SkillDialog } from "./skills.tsx";

// Only the server can supply requests. A message, even one that looks like a request,
// never creates a button. Chats refresh after replies, without polling during a stream.
export function PluginRequests({ profiles, refresh, onAdded }: {
  profiles: Profile[] | null;
  refresh?: number;
  onAdded?: (plugin: Plugin, error?: string) => void;
}) {
  const [requests, setRequests] = useState<PluginRequest[]>([]);
  const [selected, select] = useState("");
  const [notice, announce] = useState("");
  const [error, fail] = useState("");
  const [dismissing, dismissingId] = useState("");
  const generation = useRef(0);
  const chat = refresh !== undefined;
  const members = chat ? profiles?.map(p => p.id).join(",") ?? "" : "";
  useEffect(() => {
    function read() {
      const id = ++generation.current;
      void client.plugins.requests().then(all => {
        if (id !== generation.current) return;
        const ids = new Set(members.split(","));
        setRequests(all.filter(r => r.expires > Date.now() && (!chat || ids.has(r.bot))));
        fail("");
      }, (e: Error) => {
        if (id === generation.current) fail(e.message);
      });
    }
    read();
    window.addEventListener("focus", read);
    return () => {
      generation.current++;
      window.removeEventListener("focus", read);
    };
  }, [chat, members, refresh]);
  useEffect(() => {
    if (!requests.length) return;
    const expiry = Math.min(...requests.map(r => r.expires));
    const timer = setTimeout(() => {
      setRequests(all => all.filter(r => r.expires > Date.now()));
      announce("A plugin request expired. Ask the bot to request it again.");
    }, Math.max(0, expiry - Date.now()));
    return () => clearTimeout(timer);
  }, [requests]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => announce(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  const review = requests.find(r => r.id === selected);
  function forget(id: string) {
    generation.current++;
    setRequests(all => all.filter(r => r.id !== id));
    select("");
  }
  async function dismiss(request: PluginRequest) {
    dismissingId(request.id);
    try {
      await client.plugins.dismiss(request.id);
      forget(request.id);
      announce("Dismissed " + request.card.name + ".");
    } catch (e) {
      fail((e as Error).message);
    } finally {
      dismissingId("");
    }
  }
  function added(plugin: Plugin, problem = "") {
    forget(selected);
    announce(plugin.name + " installed." + (plugin.kind === "mcp" ? " Open Plugins to finish setup." : ""));
    fail(problem);
    if (onAdded) onAdded(plugin, problem);
    else void loadPlugins();
  }
  const close = () => select("");
  return (
    <>
      <div aria-live="polite" className={chat ? "grid max-h-[32dvh] gap-2 overflow-y-auto empty:hidden" : "grid gap-2 empty:hidden"}>
        {notice && <p className="text-sm">{notice}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {requests.map(request => {
          const { id, bot, card } = request;
          const name = profiles?.find(p => p.id === bot)?.name ?? "A bot";
          return (
            <section key={id} className="grid gap-2 rounded-lg border bg-card p-3 text-card-foreground">
              <h2 className="text-sm font-medium">{name} requested {card.name}</h2>
              <p className="text-sm text-muted-foreground">Available to all bots by default. Review the source before installing.</p>
              <div className="flex flex-wrap gap-2">
                <Button disabled={!!dismissing} onClick={() => select(id)} className="h-auto max-w-full whitespace-normal wrap-anywhere">Review and install {card.name}</Button>
                <Button disabled={!!dismissing} variant="outline" onClick={() => void dismiss(request)} aria-label={"Dismiss " + card.name + " from " + name}>Dismiss</Button>
              </div>
            </section>
          );
        })}
      </div>
      {review?.card.kind === "package" && <PluginDialog request={review.id} target={{ ...review.card, from: "fxbot" }} onAdded={added} onClose={close} />}
      {review?.card.kind === "skill" && <SkillDialog request={review.id} card={review.card} onAdded={added} onClose={close} />}
      {review?.card.kind === "mcp" && <EntryDialog request={review.id} card={review.card} onAdded={added} onClose={close} />}
    </>
  );
}
