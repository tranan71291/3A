# Cai 3A CRM v64 - AI Copilot Buoc 1: 3 cong cu doc that cho Tro ly AI
#   admin_ops__get_pending_approvals (du 17 loai viec cho duyet, cung ham voi Trung tam phe duyet),
#   sales_crm__get_product_inventory (ton kho / gia, cung cach tinh voi man Kho va San pham),
#   sales_crm__get_recent_orders (don da chot gan nhat cua khach, pham vi giong het app).
# Tach loi dung chung sang src/crm/lib/domain (approvals, perms, workflow, sales, stock, supply, scope) - ket qua app khong doi.
# Nhanh v64, tao tu origin/main (da co v63 - commit 01d516f). Khong co SQL moi, khong co bien moi truong moi.
#
# Chay trong terminal VS Code:
#   powershell -ExecutionPolicy Bypass -File "$HOME\Downloads\cai-dat-v64.ps1" -Repo "$HOME\3A"
# Them -BoQuaBuild neu may nay chua co .env.local va build bao thieu bien moi truong (Vercel van build lai).
#
# An toan du lieu:
#  - Dung lai neu repo co thay doi chua commit (tru phan do chinh lan cai v64 truoc de lai, tren nhanh v64).
#  - Chi ghi de tep ma ban tren repo GIONG HET ban goc 01d516f (hoac da la ban v64). Tep nao da bi sua khac
#    (vd sua tay sau v63) thi dung lai, liet ke ra, KHONG ghi de gi ca.
#  - Kiem tra lai noi dung tung tep sau khi chep; loi o bat ky buoc nao thi dung, chua day gi len GitHub.
param(
  [string]$Zip = "$HOME\Downloads\3A-CRM-v64.zip",
  [string]$Repo = "$HOME\3A",
  [switch]$BoQuaBuild
)
$ErrorActionPreference = 'Stop'
$Branch = 'v64'
$BaseCommit = '01d516fa867acc4998c96f95a6feca30cf8610f6'
function Check($msg) { if ($LASTEXITCODE -ne 0) { Write-Host "LOI: $msg (ma $LASTEXITCODE). Dung lai, chua day gi len GitHub." -ForegroundColor Red; exit 1 } }
function Fail($msg) { Write-Host "LOI: $msg" -ForegroundColor Red; exit 1 }

if (-not (Test-Path $Zip)) { Fail "Khong thay file zip: $Zip" }
git --version | Out-Null
Check "chua cai Git (tai o git-scm.com)"
if (-not (Test-Path (Join-Path $Repo '.git'))) { Fail "$Repo khong phai repo git. Chay lai voi -Repo <thu muc repo 3A da clone tu GitHub>." }
Set-Location $Repo
Write-Host "Repo: $Repo" -ForegroundColor Cyan

$gname = git config user.name
$gmail = git config user.email
if (-not $gname -or -not $gmail) { Write-Host "LOI: Git tren may nay chua co ten / email. Chay 2 lenh sau roi chay lai script:" -ForegroundColor Red; Write-Host '  git config --global user.name "Ten cua ban"'; Write-Host '  git config --global user.email "email-github-cua-ban"'; exit 1 }

# ---- Giai nen va doc danh sach tep ----
$tmp = Join-Path $env:TEMP ("3a-v64-" + [guid]::NewGuid().ToString('N'))
Expand-Archive -Path $Zip -DestinationPath $tmp
$src = Join-Path $tmp '3A-CRM-v64'
$manifestPath = Join-Path $src 'manifest-v64.txt'
if (-not (Test-Path $manifestPath)) { Remove-Item -Recurse -Force $tmp; Fail "Zip khong dung ban v64 (thieu manifest-v64.txt)" }
$entries = @(Get-Content $manifestPath | Where-Object { $_ -and -not $_.StartsWith('#') } | ForEach-Object {
  $p = $_.Split('|'); [pscustomobject]@{ Path = $p[0]; Base = $p[1]; New = $p[2] }
})
foreach ($e in $entries) { if (-not (Test-Path (Join-Path $src $e.Path))) { Remove-Item -Recurse -Force $tmp; Fail "Zip thieu tep $($e.Path)" } }
Write-Host "Goi v64: $($entries.Count) tep." -ForegroundColor Cyan

# ---- Repo sach (hoac chi con dau vet cua lan cai v64 truoc) ----
$dirty = @(git status --porcelain)
Check "kiem tra trang thai repo"
if ($dirty.Count -gt 0) {
  $branchNow = (git rev-parse --abbrev-ref HEAD).Trim()
  $managed = @($entries | ForEach-Object { $_.Path })
  $paths = $dirty | ForEach-Object { (($_.Substring(3)) -replace '^.* -> ', '').Trim('"') }
  $other = @($paths | Where-Object { $managed -notcontains $_ -and $_ -notmatch '^src/crm/lib/domain/$' -and $_ -notmatch '^package-lock\.json$' })
  if ($other.Count -gt 0 -or $branchNow -ne $Branch) {
    Write-Host "LOI: repo dang co thay doi chua commit:" -ForegroundColor Red; $dirty | Select-Object -First 15 | ForEach-Object { Write-Host "  $_" }
    Write-Host "Commit / cat (git stash) cac thay doi do roi chay lai." -ForegroundColor Yellow; Remove-Item -Recurse -Force $tmp; exit 1
  }
  Write-Host "Repo con thay doi tu lan cai v64 truoc (chi cac tep cua goi v64, nhanh v64): khoi phuc ve ban da commit roi cai lai." -ForegroundColor Yellow
  foreach ($e in $entries) {
    git rev-parse --verify --quiet "HEAD:$($e.Path)" | Out-Null
    if ($LASTEXITCODE -eq 0) { git checkout -- $e.Path; Check "khoi phuc $($e.Path)" } elseif (Test-Path $e.Path) { Remove-Item -Force $e.Path }
  }
}

git fetch origin
Check "lay ban moi tu GitHub (git fetch)"
git merge-base --is-ancestor $BaseCommit origin/main
if ($LASTEXITCODE -ne 0) { Remove-Item -Recurse -Force $tmp; Fail "origin/main chua co ban v63 (commit 01d516f). Gop v63 vao main truoc." }

git rev-parse --verify --quiet $Branch | Out-Null
if ($LASTEXITCODE -eq 0) {
  git checkout $Branch
  Check "chuyen sang nhanh $Branch"
  git ls-remote --exit-code --heads origin $Branch | Out-Null
  if ($LASTEXITCODE -eq 0) { git merge --ff-only "origin/$Branch"; Check "cap nhat nhanh $Branch tu GitHub (git merge --ff-only)" }
} else {
  git ls-remote --exit-code --heads origin $Branch | Out-Null
  if ($LASTEXITCODE -eq 0) { git checkout -b $Branch --track "origin/$Branch"; Check "lay nhanh $Branch tu GitHub" }
  else { git checkout --no-track -b $Branch origin/main; Check "tao nhanh $Branch tu origin/main" }
}

# ---- Chi ghi de tep chua bi sua so voi ban goc ----
$conflicts = @(); $todo = @(); $same = 0
foreach ($e in $entries) {
  $cur = (git rev-parse --verify --quiet "HEAD:$($e.Path)")
  if ($cur) { $cur = $cur.Trim() } else { $cur = '' }
  if ($cur -eq $e.New) { $same++ }
  elseif (($e.Base -eq 'NEW' -and -not $cur) -or ($cur -eq $e.Base)) { $todo += $e }
  else { $conflicts += $e.Path }
}
if ($conflicts.Count -gt 0) {
  Write-Host "LOI: cac tep sau tren nhanh $Branch da khac ban goc v63 va khac ban v64 (co the da sua tay). KHONG ghi de gi:" -ForegroundColor Red
  $conflicts | ForEach-Object { Write-Host "  $_" }
  Write-Host "Gui danh sach nay cho 3A de gop thu cong." -ForegroundColor Yellow
  Remove-Item -Recurse -Force $tmp; exit 1
}
Write-Host "Can chep $($todo.Count) tep; $same tep da la ban v64." -ForegroundColor Cyan

foreach ($e in $todo) {
  $dst = Join-Path $Repo $e.Path
  $dir = Split-Path $dst -Parent
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force $dir | Out-Null }
  Copy-Item -Force (Join-Path $src $e.Path) $dst
}
Remove-Item -Recurse -Force $tmp

# Kiem tra lai noi dung (git hash-object tinh theo cach git luu, khong phu thuoc CRLF/LF)
foreach ($e in $entries) {
  $h = (git hash-object -- $e.Path).Trim()
  Check "doc lai $($e.Path)"
  if ($h -ne $e.New) { Fail "Tep $($e.Path) sau khi chep khong dung noi dung goi v64 ($h). Chay lai script." }
}
Write-Host "Da chep va kiem tra du $($entries.Count) tep." -ForegroundColor Green

npm.cmd install --no-audit --no-fund
Check "npm install"
if ($BoQuaBuild) { Write-Host "Bo qua build thu (Vercel se build)." -ForegroundColor Yellow } else {
  npm.cmd run build
  Check "npm run build (neu bao thieu bien moi truong: chay lai voi -BoQuaBuild)"
}

foreach ($e in $entries) { git add -- $e.Path; Check "git add $($e.Path)" }
git add -- package.json package-lock.json
Check "git add package*.json"
git status --short
git diff --cached --quiet
if ($LASTEXITCODE -eq 0) { Write-Host "Khong co gi moi de commit (nhanh $Branch da la ban v64)." -ForegroundColor Yellow }
else {
  git commit -m "v64 (AI Copilot Buoc 1): get_pending_approvals du 17 loai (approvalCandidates dung chung voi Trung tam phe duyet, gio VN); get_product_inventory (stockFigures, dang dat Hang, gia + gia von theo quyen); get_recent_orders (don ban cu + moi, Getfly, du an chot, don xuong; pham vi chuyen tu App.tsx sang domain/scope); quyen may chu doc bang Phan quyen (app-perms); tach loi sang src/crm/lib/domain (perms, workflow, sales, stock, supply, scope, approvals)"
  Check "git commit"
}
git push -u origin $Branch
Check "git push"
Write-Host ""
Write-Host "Xong nhanh $Branch. Viec tiep theo:" -ForegroundColor Green
Write-Host "  1. Khong co SQL moi, khong co bien moi truong moi."
Write-Host "  2. Mo Pull Request tu nhanh $Branch vao main, xem ban Vercel Preview truoc khi gop."
Write-Host "  3. Thu Copilot theo vai tro: lenh mau trong README (muc v64) va bao cao v64 (scripts/copilot-test.mjs ask)."
