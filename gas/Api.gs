/**
 * 3つの画面（内定者サイト・管理サイト・発行ページ）から呼ばれる入口。
 * 「実行ユーザー：自分」「アクセス：全員」のウェブアプリとして公開する。
 * 画面からは POST（text/plain）で { action, ... } の JSON を送る。
 */
function doGet() {
  return json_({ ok: true, service: 'naitei-portal', version: 2 });
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_(fail_('bad_request')); }
  return json_(route_(req));
}

function route_(req) {
  CO_ = null; TABLES_ = {}; MASTER_ = null;
  const R = {
    // 内定者
    meta: () => meta_(req), login: () => login_(req),
    data: () => asStudent_(req, data_), check: () => asStudent_(req, check_), file: () => asStudent_(req, studentFile_),
    addEvent: () => asStudent_(req, addEvent_), deleteEvent: () => asStudent_(req, deleteEvent_),
    // お客様の担当者
    adminMeta: () => adminMeta_(req), adminLogin: () => adminLogin_(req),
    adminData: () => asAdmin_(req, adminData_), adminSave: () => asAdmin_(req, adminSave_), adminDelete: () => asAdmin_(req, adminDelete_),
    adminStudentsAdd: () => asAdmin_(req, adminStudentsAdd_), adminIssue: () => asAdmin_(req, adminIssue_),
    adminSettings: () => asAdmin_(req, adminSettings_), adminYearAdd: () => asAdmin_(req, adminYearAdd_), adminYearSave: () => asAdmin_(req, adminYearSave_),
    adminMember: () => asAdmin_(req, adminMember_), adminUpload: () => asAdmin_(req, adminUpload_), adminFile: () => asAdmin_(req, adminFile_),
    adminPreview: () => asAdmin_(req, adminPreview_),
    // 社内担当者
    staffLogin: () => staffLogin_(req), issueList: () => asStaff_(req, issueList_), issueCreate: () => asStaff_(req, issueCreate_),
    issueCompany: () => asStaff_(req, issueCompany_), issueMember: () => asStaff_(req, issueMember_),
    issueStatus: () => asStaff_(req, issueStatus_), issueOpen: () => asStaff_(req, issueOpen_),
  };
  if (!Object.prototype.hasOwnProperty.call(R, req.action)) return fail_('unknown_action');
  try {
    return R[req.action]();
  } catch (err) {
    if (err.shown) return fail_('message', { message: err.message });
    console.error(req.action, err && err.stack || err);
    return fail_('server_error');
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
