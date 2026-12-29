// Run only by osascript -l JavaScript. A human must operate this dialog.
ObjC.import('AppKit');
ObjC.import('Foundation');
function run(argv) {
  var raw = $.NSString.stringWithContentsOfFileEncodingError(argv[0], $.NSUTF8StringEncoding, null);
  if (!raw) throw new Error('Cannot read approval request');
  var plan = JSON.parse(ObjC.unwrap(raw));
  var app = $.NSApplication.sharedApplication;
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
  var alert = $.NSAlert.alloc.init;
  alert.messageText = 'Підтвердити зміни?';
  alert.informativeText = plan.summary;
  alert.addButtonWithTitle('Ні');
  alert.addButtonWithTitle('Підтвердити');
  alert.addButtonWithTitle('Скасувати');
  app.activateIgnoringOtherApps(true);
  var result = Number(alert.runModal);
  return result === 1001 ? 'APPROVE ' + plan.sha256 : result === 1000 ? 'DECLINE' : result === 1002 ? 'CANCEL' : 'ERROR unexpected-modal-response ' + result;
}
