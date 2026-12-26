// Plays a Short over the page. Without this script (or without <dialog>) the
// link still opens the video itself. Nothing loads until someone taps.
(function () {
  if (!window.HTMLDialogElement || !HTMLDialogElement.prototype.showModal) return;
  var box = document.createElement('dialog');
  box.className = 'short-player';
  box.innerHTML = '<button type="button">Close</button><video controls playsinline preload="none"></video>';
  document.body.appendChild(box);
  var video = box.querySelector('video');

  document.addEventListener('click', function (e) {
    var link = e.target.closest && e.target.closest('a.short');
    if (!link || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    box.setAttribute('aria-label', 'Video: ' + link.querySelector('b').textContent);
    video.poster = link.querySelector('img').src;
    video.src = link.href;
    box.showModal();
    var started = video.play();
    if (started) started.catch(function () { /* the play button is there */ });
  });
  box.querySelector('button').addEventListener('click', function () { box.close(); });
  box.addEventListener('click', function (e) { if (e.target === box) box.close(); });
  box.addEventListener('close', function () {
    video.pause();
    video.removeAttribute('src');
    video.load();
  });
})();
