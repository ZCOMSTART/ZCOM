"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";

const POLL_MS = 2500;
const ICE_TIMEOUT_MS = 12000;

async function gatheredDescription(peer) {
  if (peer.iceGatheringState === "complete") return peer.localDescription.sdp;
  await new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      peer.removeEventListener("icegatheringstatechange", changed);
      reject(new Error("Could not gather network information for the call."));
    }, ICE_TIMEOUT_MS);
    function changed() {
      if (peer.iceGatheringState !== "complete") return;
      window.clearTimeout(timer);
      peer.removeEventListener("icegatheringstatechange", changed);
      resolve();
    }
    peer.addEventListener("icegatheringstatechange", changed);
    changed();
  });
  return peer.localDescription.sdp;
}

function stopMedia(call) {
  if (!call) return;
  window.clearTimeout(call.disconnectTimer);
  window.clearTimeout(call.connectTimer);
  call.peer.onconnectionstatechange = null;
  call.peer.ontrack = null;
  call.peer.close();
  call.stream.getTracks().forEach((track) => track.stop());
}

export default function VoiceCalls({ user, notify }) {
  const [session] = useState(() => globalThis.crypto?.randomUUID());
  const [incoming, setIncoming] = useState(null);
  const [display, setDisplay] = useState(null);
  const [working, setWorking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const active = useRef(null);
  const busy = useRef(false);
  const pending = useRef(null);
  const mounted = useRef(false);
  const audio = useRef(null);
  const lastPollError = useRef(null);

  const playRemote = useCallback((call) => {
    if (!call.remoteStream || !audio.current || active.current !== call) return;
    audio.current.srcObject = call.remoteStream;
    audio.current.play().catch(() => setAudioBlocked(true));
  }, []);

  const closeLocal = useCallback((call) => {
    if (active.current !== call) return;
    active.current = null;
    stopMedia(call);
    if (audio.current) audio.current.srcObject = null;
    setDisplay(null);
    setMuted(false);
    setAudioBlocked(false);
  }, []);

  const finish = useCallback(async (call, message) => {
    if (!call || active.current !== call) return;
    closeLocal(call);
    const { error } = await supabase.rpc("finish_voice_call", { call_id: call.id, session_id: session, decline: false });
    if (error) notify(`Could not end the call: ${error.message}`, "error");
    if (message) notify(message, "error");
  }, [closeLocal, notify, session]);

  const prepare = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection || !session) {
      throw new Error("Voice calls require a supported browser and a secure connection.");
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    let peer;
    try {
      peer = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] });
      stream.getAudioTracks().forEach((track) => peer.addTrack(track, stream));
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop());
      throw error;
    }
    const call = { peer, stream, id: null, remoteSet: false, remoteStream: null, disconnectTimer: null, connectTimer: null };
    pending.current = call;
    peer.ontrack = (event) => {
      call.remoteStream = event.streams[0] || new MediaStream([event.track]);
      playRemote(call);
    };
    peer.onconnectionstatechange = () => {
      if (active.current !== call) return;
      const state = peer.connectionState;
      if (state === "connected") {
        window.clearTimeout(call.connectTimer);
        window.clearTimeout(call.disconnectTimer);
        setDisplay((current) => current && { ...current, state: "Connected" });
      } else if (state === "failed") {
        finish(call, "The call could not connect. Your network may require a TURN server.");
      } else if (state === "disconnected") {
        window.clearTimeout(call.disconnectTimer);
        call.disconnectTimer = window.setTimeout(() => finish(call, "The call was disconnected."), 12000);
      }
    };
    return call;
  }, [finish, playRemote, session]);

  const start = useCallback(async (conversationId) => {
    if (busy.current || active.current || incoming) {
      notify("Finish your current call before starting another.", "error");
      return;
    }
    busy.current = true;
    setWorking(true);
    let call;
    try {
      call = await prepare();
      await call.peer.setLocalDescription(await call.peer.createOffer());
      const offer = await gatheredDescription(call.peer);
      const { data, error } = await supabase.rpc("start_voice_call", { target_conversation: conversationId, session_id: session, call_offer: offer });
      if (error) throw error;
      call.id = data;
      if (!mounted.current) {
        await supabase.rpc("finish_voice_call", { call_id: call.id, session_id: session, decline: false });
        stopMedia(call);
        return;
      }
      pending.current = null;
      active.current = call;
      playRemote(call);
      setDisplay({ name: "Friend", state: "Calling..." });
    } catch (error) {
      stopMedia(call);
      pending.current = null;
      if (mounted.current) notify(`Could not start call: ${error.message}`, "error");
    } finally {
      busy.current = false;
      if (mounted.current) setWorking(false);
    }
  }, [incoming, notify, playRemote, prepare, session]);

  const accept = useCallback(async () => {
    if (!incoming || busy.current || active.current) return;
    const invitation = incoming;
    busy.current = true;
    setWorking(true);
    let call;
    try {
      call = await prepare();
      await call.peer.setRemoteDescription({ type: "offer", sdp: invitation.offer });
      call.remoteSet = true;
      await call.peer.setLocalDescription(await call.peer.createAnswer());
      const answer = await gatheredDescription(call.peer);
      const { error } = await supabase.rpc("answer_voice_call", { call_id: invitation.id, session_id: session, call_answer: answer });
      if (error) throw error;
      call.id = invitation.id;
      if (!mounted.current) {
        await supabase.rpc("finish_voice_call", { call_id: call.id, session_id: session, decline: false });
        stopMedia(call);
        return;
      }
      pending.current = null;
      active.current = call;
      playRemote(call);
      setIncoming(null);
      setDisplay({ name: invitation.other_name || "Friend", state: call.peer.connectionState === "connected" ? "Connected" : "Connecting..." });
      if (call.peer.connectionState !== "connected") call.connectTimer = window.setTimeout(() => finish(call, "The call could not connect. Your network may require a TURN server."), 30000);
    } catch (error) {
      stopMedia(call);
      pending.current = null;
      if (mounted.current) notify(`Could not answer call: ${error.message}`, "error");
    } finally {
      busy.current = false;
      if (mounted.current) setWorking(false);
    }
  }, [finish, incoming, notify, playRemote, prepare, session]);

  async function decline() {
    if (!incoming || busy.current) return;
    setWorking(true);
    busy.current = true;
    const { error } = await supabase.rpc("finish_voice_call", { call_id: incoming.id, session_id: session, decline: true });
    if (error) notify(`Could not decline call: ${error.message}`, "error");
    else setIncoming(null);
    busy.current = false;
    setWorking(false);
  }

  useEffect(() => {
    if (!user || !session || window.self !== window.top) return;
    mounted.current = true;
    let running = false;
    async function poll() {
      if (running) return;
      running = true;
      const current = active.current;
      const { data, error } = await supabase.rpc("poll_voice_calls", { session_id: session });
      running = false;
      if (!mounted.current) return;
      if (error) {
        if (lastPollError.current !== error.message) notify(`Could not check calls: ${error.message}`, "error");
        lastPollError.current = error.message;
        if (current && active.current === current) finish(current, "Call signaling is unavailable.");
        return;
      }
      lastPollError.current = null;
      const invitation = data.find((item) => item.recipient === user.id && item.status === "ringing");
      setIncoming(invitation || null);
      if (!current || active.current !== current) return;
      const row = data.find((item) => item.id === current.id);
      if (!row || row.status === "ended" || row.status === "declined") {
        closeLocal(current);
        notify(row?.status === "declined" ? "The call was declined." : "The call ended.");
        return;
      }
      setDisplay((previous) => previous && { ...previous, name: row.other_name || "Friend" });
      if (row.answer && !current.remoteSet) {
        current.remoteSet = true;
        try {
          await current.peer.setRemoteDescription({ type: "answer", sdp: row.answer });
          if (active.current !== current) return;
          const connected = current.peer.connectionState === "connected";
          setDisplay((previous) => previous && { ...previous, state: connected ? "Connected" : "Connecting..." });
          if (!connected) current.connectTimer = window.setTimeout(() => finish(current, "The call could not connect. Your network may require a TURN server."), 30000);
        } catch (error) {
          finish(current, `Could not connect the call: ${error.message}`);
        }
      }
    }
    poll();
    const timer = window.setInterval(poll, POLL_MS);
    return () => {
      mounted.current = false;
      window.clearInterval(timer);
      const call = active.current;
      if (call) {
        active.current = null;
        stopMedia(call);
        supabase.rpc("finish_voice_call", { call_id: call.id, session_id: session, decline: false }).then(({ error }) => {
          if (error) console.error("Could not end call:", error.message);
        });
      }
      if (pending.current) { stopMedia(pending.current); pending.current = null; }
    };
  }, [user?.id, session, closeLocal, finish, notify]);

  useEffect(() => {
    if (!user || window.self !== window.top) return;
    function receive(event) {
      if (event.origin !== window.location.origin || event.data?.type !== "zcom-start-voice-call") return;
      const ownFrame = Array.from(document.querySelectorAll(".window-content iframe")).some((frame) => frame.contentWindow === event.source);
      if (event.source !== window && !ownFrame) return;
      if (typeof event.data.conversationId === "string") start(event.data.conversationId);
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [start, user?.id]);

  if (!user || !session) return null;
  return <>
    <audio ref={audio} autoPlay playsInline />
    {(incoming || display || working) && <section className="voice-call-panel" aria-label="Voice call" role="status">
      {incoming && !display ? <>
        <strong>Incoming call from {incoming.other_name || "Friend"}</strong>
        <div><button className="primary-button" disabled={working} onClick={accept}>Accept</button>{" "}
          <button className="outline-button" disabled={working} onClick={decline}>Decline</button></div>
      </> : display ? <>
        <strong>{display.name}</strong><span>{display.state}</span>
        <div><button className="outline-button" onClick={() => {
          const next = !muted;
          active.current?.stream.getAudioTracks().forEach((track) => { track.enabled = !next; });
          setMuted(next);
        }}>{muted ? "Unmute" : "Mute"}</button>{" "}
          <button className="outline-button" onClick={() => finish(active.current)}>Hang up</button></div>
        {audioBlocked && <button className="text-button" onClick={() => audio.current?.play().then(() => setAudioBlocked(false)).catch((error) => notify(`Could not play audio: ${error.message}`, "error"))}>Enable audio</button>}
      </> : <strong>Preparing call...</strong>}
    </section>}
  </>;
}
