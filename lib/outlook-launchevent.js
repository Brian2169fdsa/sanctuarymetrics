/* Runs in Outlook when someone starts a new email, reply or forward: swaps
   whatever signature Outlook has for the company one. Classic Outlook on
   Windows runs this file on its own, so: plain older JavaScript, one file,
   no imports and no page. If anything goes wrong the email is left as it was
   and the Exchange rule adds the signature after sending. */
var LOOKUP_URL = '__LOOKUP_URL__';
var LOOKUP_TIMEOUT_MS = 10000;

function lookup(email, done) {
  var finished = false;
  function finish(result) { if (!finished) { finished = true; done(result); } }
  try {
    var x = new XMLHttpRequest();
    x.open('POST', LOOKUP_URL, true);
    x.timeout = LOOKUP_TIMEOUT_MS;
    x.setRequestHeader('Content-Type', 'text/plain');
    x.onreadystatechange = function () {
      if (x.readyState !== 4) { return; }
      var body = null;
      try { body = x.status === 200 ? JSON.parse(x.responseText) : null; } catch (e) { body = null; }
      finish(body);
    };
    x.ontimeout = function () { finish(null); };
    x.onerror = function () { finish(null); };
    x.send(JSON.stringify({ email: email }));
  } catch (e) { finish(null); }
}

function onNewMessageComposeHandler(event) {
  var ended = false;
  function end() { if (!ended) { ended = true; event.completed(); } }
  try {
    var item = Office.context.mailbox.item;
    lookup(Office.context.mailbox.userProfile.emailAddress, function (sig) {
      /* nobody on the list (or no answer): keep their own signature */
      if (!sig || !sig.found) { end(); return; }
      var insert = function () {
        item.body.setSignatureAsync(sig.html, { coercionType: Office.CoercionType.Html }, function (r) {
          if (r.status === Office.AsyncResultStatus.Succeeded) { end(); return; }
          /* a plain-text email can't take the designed one */
          item.body.setSignatureAsync(sig.text, { coercionType: Office.CoercionType.Text }, end);
        });
      };
      try {
        if (typeof item.disableClientSignatureAsync === 'function') { item.disableClientSignatureAsync(insert); } else { insert(); }
      } catch (e) { try { insert(); } catch (e2) { end(); } }
    });
  } catch (e) { end(); }
}

Office.actions.associate('onNewMessageComposeHandler', onNewMessageComposeHandler);
