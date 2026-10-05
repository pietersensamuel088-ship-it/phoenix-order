namespace PhoenixTray;

/// <summary>
/// Re-read state machine (pure). Server asks via heartbeat `re_read: true` (or the menu calls Start):
/// offset resets to 0, whole file is re-sent as history, then `re_read_done: true` rides the next heartbeat.
/// Nothing is persisted: a restart mid-re-read is re-requested by the server, which keeps the flag until done.
/// </summary>
public class LogRereader
{
    readonly object g = new();
    bool active, resetPending, doneReady;

    public bool Active { get { lock (g) return active; } }
    public bool DoneToSend { get { lock (g) return doneReady; } }

    public void Start() { lock (g) { active = true; resetPending = true; doneReady = false; } }

    /// <summary>True once per Start: caller must set the read offset to 0.</summary>
    public bool TakeReset() { lock (g) { var r = resetPending; resetPending = false; return r; } }

    /// <summary>Tailer hit EOF and the send queue is empty.</summary>
    public void Caught() { lock (g) { if (active && !resetPending) doneReady = true; } }

    /// <summary>Heartbeat result. sentDone = the body carried re_read_done. Failed beat changes nothing (retried next beat).</summary>
    public void OnHeartbeat(bool ok, bool sentDone, bool reRead)
    {
        lock (g)
        {
            if (!ok) return;
            if (sentDone) { active = false; doneReady = false; }
            if (reRead && !active) Start();
        }
    }
}
