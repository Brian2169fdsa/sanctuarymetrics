/* ============================================================================
   The company email signature: one design, filled in from one row of
   public.signature_staff. Matches the Exchange "Signature - …" mail flow
   rules, so emails look the same whichever one adds it.

   The confidentiality notice must keep the words "42 CFR Part 2" and the
   tagline must keep "True Healing": the Exchange rules skip any email that
   already contains them, which is what stops people getting two signatures.
   ========================================================================== */

const IMG = 'https://irp.cdn-website.com/53a051d0/dms3rep/multi/';
const MAIN_LINE = '(844) 978-8783';
const FAX = '(480) 281-5225';
const ADDRESS = '1940 E Thunderbird Rd. Ste. 206, Phoenix, AZ 85022';
const NOTICE = 'CONFIDENTIALITY NOTICE: This email and any attachments are privileged and confidential and may contain protected health information (PHI) protected by law, including HIPAA (45 CFR Parts 160 & 164) and 42 CFR Part 2. It is intended only for the named recipient(s). If you are not the intended recipient, any review, use, disclosure, distribution, printing, copying or storing of this message is strictly prohibited and may subject you to civil or criminal penalties. If you received this in error, notify the sender and destroy all copies, including attachments; failure to do so may be cause for legal action.';

function esc(s) {
  return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function icon(file, alt) {
  return '<img src="' + IMG + file + '" alt="' + alt + '" width="16" height="16" style="vertical-align:middle">&nbsp; ';
}
function social(href, file, alt) {
  return '<a href="' + href + '"><img src="' + IMG + file + '" alt="' + alt + '" width="24" height="24" style="vertical-align:middle;border:0;"></a>';
}
const ICONS = { Main: 'Cyan+Landline+Phone+Icon.png', Phone: 'Cyan+Landline+Phone+Icon.png', Mobile: 'mobile_default_39b0de.png', Fax: 'Cyan+Fax+Machine+Icon.png' };
/* the numbers in the signature, top to bottom. People who haven't changed theirs
   on signature.html (numbers is null) get the main line, their own, and the fax. */
function numbers(p) {
  if (Array.isArray(p.numbers)) { return p.numbers.filter(function (n) { return n && ICONS[n.type] && n.number; }).map(function (n) { return { type: n.type, number: n.number }; }); }
  const own = [p.phone && { type: 'Phone', number: p.phone }, p.mobile && { type: 'Mobile', number: p.mobile }];
  if (p.mobile_first) { own.reverse(); }
  return [{ type: 'Main', number: MAIN_LINE }].concat(own.filter(Boolean), [{ type: 'Fax', number: FAX }]);
}
/* a Microsoft "Bookings with me" page, for the few people who use one */
function bookingUrl(p) {
  return /^https:\/\/(?:outlook\.office\.com|bookings\.cloud\.microsoft)\/bookwithme\/[^\s"<>]+$/.test(p.booking_url || '') ? p.booking_url : '';
}
function displayName(p) { return p.name + (p.credentials ? ', ' + p.credentials : ''); }

function html(p) {
  const mail = esc(p.email_shown);
  return '<table cellpadding="0" cellspacing="0" border="0" style="max-width:600px;"><tr><td style="font-size:0;">' +
    '<table cellpadding="0" cellspacing="0"><tr><td width="172" valign="middle">' +
    '<div style="display:inline-block;vertical-align:middle;width:150px;margin:0 22px 14px 0;">' +
    '<a href="https://sanctuaryRC.com"><img src="' + IMG + 'Untitled+design+%2812%29.png" alt="Sanctuary" width="150" style="display:block;max-width:100%;height:auto;border:0;"></a>' +
    '<div class="sd"><div style="height:14px;font-size:0;">&nbsp;</div>' +
    '<a href="https://sanctuaryrecoverycenters.isolvedhire.com"><img src="' + IMG + 'We-re+Hiring_+See+Open+Positions.png" alt="Now hiring" width="150" style="display:block;max-width:100%;height:auto;border:0;"></a></div></div></td>' +
    '<td valign="top"><div style="display:inline-block;vertical-align:top;border-left:2px solid #1B8ED0;padding-left:18px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:20px;">' +
    '<span style="font-size:17px;font-weight:bold;color:#1B8ED0;">' + esc(displayName(p)) + '</span><br>' +
    (p.title ? '<b>' + esc(p.title) + '</b><br>' : '') +
    numbers(p).map(function (n) { return icon(ICONS[n.type], n.type) + esc(n.number) + '<br>'; }).join('') +
    '<b style="color:#1B8ED0;">Sanctuary Recovery Centers</b><br><i>True Healing &amp; Continued Care</i><br><br>' +
    icon('email_default_39b0de.png', 'Email') + '<a href="mailto:' + mail + '" style="color:#1B8ED0;text-decoration:none;">' + mail + '</a><br>' +
    icon('map_default_39b0de.png', 'Map') + ADDRESS + '<br>' +
    icon('website_default_39b0de.png', 'Web') + '<a href="https://sanctuaryRC.com" style="color:#1B8ED0;text-decoration:none;font-weight:bold;">sanctuaryRC.com</a>' +
    (bookingUrl(p) ? '<br><a href="' + esc(bookingUrl(p)) + '" style="color:#1B8ED0;text-decoration:none;font-weight:bold;">Book time to meet with me</a>' : '') + '<br><br>' +
    social('https://www.facebook.com/sanctuaryrecoverycenters', 'facebook_default_535353.png', 'Facebook') + '&nbsp;&nbsp; ' +
    social('https://linkedin.com/company/sanctuary-recovery-centers', 'linkedin_default_535353.png', 'LinkedIn') + '&nbsp;&nbsp; ' +
    social('https://www.instagram.com/sanctuaryrecoverycenters_/', 'instagram_default_535353.png', 'Instagram') + '&nbsp;&nbsp; ' +
    social('https://youtube.com/@sanctuaryrecoverycenters7449', 'youtube_default_535353.png', 'YouTube') +
    '</div></td></tr></table></td></tr></table>' +
    '<p style="font-family:Arial,Helvetica,sans-serif;font-size:10px;line-height:14px;color:#8a8a8a;margin:16px 0 0;">' + esc(NOTICE) + '</p>';
}

/* for emails written as plain text */
function text(p) {
  return [displayName(p), p.title].concat(numbers(p).map(function (n) { return n.type + ': ' + n.number; }), [
    'Sanctuary Recovery Centers', 'True Healing & Continued Care', p.email_shown, ADDRESS, 'sanctuaryRC.com',
    bookingUrl(p) && 'Book time to meet with me: ' + bookingUrl(p), '', NOTICE])
    .filter(function (l) { return l || l === ''; }).join('\n');
}

module.exports = { html: html, text: text, bookingUrl: bookingUrl, numbers: numbers, TYPES: Object.keys(ICONS), ADDRESS: ADDRESS };
