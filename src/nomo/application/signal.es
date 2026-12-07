module nomo.application.signal;

import std.task.Scheduler;
import std.task.channel.{Channel, ChannelOps, Sender, Receiver};

// Single-consumer notification. The caller keeps the data or condition, so
// several changes before the next dispatch need only one pending wakeup.
public type Signal = { private owner: Scheduler, private tx: Sender<unit>, private rx: Receiver<unit> };

impl Signal {
    public flow new(owner: Scheduler) -> Signal {
        let channels: ![ChannelOps => []] = Channel.handlers(owner);
        let (tx, rx) = handle { Channel.bounded<unit>(1).unwrap() } with channels;
        return Signal { owner, tx, rx };
    }

    public flow another(self) -> Signal { return Signal.new(self.owner); }

    public flow notify(self) -> unit {
        let channels: ![ChannelOps => []] = Channel.handlers(self.owner);
        let sent = handle { self.tx.try_send(()) } with channels;
    }

    public flow wait(self) -> unit {
        let channels: ![ChannelOps => []] = Channel.handlers(self.owner);
        handle { self.rx.recv().unwrap().unwrap() } with channels
    }
}
