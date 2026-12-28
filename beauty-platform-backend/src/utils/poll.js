// A worker-only process relies on this timer to stay alive between polls.
module.exports = function poll(run, interval, failureMessage) {
  const controller = new AbortController();
  let timer;
  let active;
  function tick() {
    active = run(controller.signal)
      .catch(error => console.error(failureMessage, error.name))
      .finally(() => {
        if (!controller.signal.aborted) timer = setTimeout(tick, interval);
      });
  }
  tick();
  return () => {
    controller.abort();
    clearTimeout(timer);
    return active;
  };
};
