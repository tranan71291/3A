# =====================================================================
#  !!! THU TU TRIEN KHAI v66: DEPLOY CODE v66 XONG (Vercel chay ban v66) MOI CHAY supabase-v66.sql !!!
#  Chay SQL truoc: app cu tao PO khong co trang thai se bi may chu chan, khong tao duoc PO cho toi khi deploy v66.
#  Script nay KHONG chay SQL. Chay SQL bang tay trong Supabase > SQL Editor SAU KHI da deploy v66.
# =====================================================================
# Cai 3A CRM v66 - De xuat mua hang -> Phong Mua -> Ban Lanh Dao -> Dat hang -> Nhap kho:
#   - Trang thai DRAFT / PENDING_PURCHASING / PURCHASING_REVIEW / PENDING_BOD / APPROVED_ORDERED / PARTIAL_RECEIVED / COMPLETED / REJECTED / CANCELLED
#   - Tham quyen Phong Mua (Cai dat > Quy trinh & phe duyet): han muc, tang gia, gia von, NCC moi / ngoai danh sach chuan, tam ung
#   - Khong tu duyet khi vuot tham quyen; lich su chinh sua; ngay ve goc / hien tai + canh bao Tre X ngay; nhap kho tung phan
#   - May chu: supabase-v66.sql (trigger po_guard, $/purchaseCfg chi Giam doc ghi)
# Nhanh v66 noi tiep v65: tao tu origin/main neu main da co v65, neu chua thi tu origin/v65 (PR v66 se gom ca v65).
# Khong co bien moi truong moi, khong doi phien ban du lieu.
#
# Chay trong terminal VS Code:
#   powershell -ExecutionPolicy Bypass -File "$HOME\Downloads\cai-dat-v66.ps1" -Repo "$HOME\3A"
# Them -BoQuaBuild neu may nay chua co .env.local va build bao thieu bien moi truong (Vercel van build lai).
#
# An toan du lieu:
#  - Dung lai neu repo co thay doi chua commit (tru phan do chinh lan cai v66 truoc de lai, tren nhanh v66).
#  - Chi ghi de tep ma ban tren repo GIONG HET ban v65 (hoac da la ban v66). Tep nao da bi sua khac
#    (vd sua tay sau v65) thi dung lai, liet ke ra, KHONG ghi de gi ca.
#  - Kiem tra lai noi dung tung tep sau khi chep; loi o bat ky buoc nao thi dung, chua day gi len GitHub.
param(
  [string]$Zip = "$HOME\Downloads\3A-CRM-v66.zip",
  [string]$Repo = "$HOME\3A",
  [switch]$BoQuaBuild
)
$ErrorActionPreference = 'Stop'
$Branch = 'v66'
# Dau hieu da co v65: tep nay dung noi dung ban v65 (v66 khong sua tep nay)
$MarkPath = 'src/lib/ai/skills/alux_production/materials.ts'
$MarkBlob = '7c1e5e79ab708ef2e65d7cffb26a660f7828a698'
function Check($msg) { if ($LASTEXITCODE -ne 0) { Write-Host "LOI: $msg (ma $LASTEXITCODE). Dung lai, chua day gi len GitHub." -ForegroundColor Red; exit 1 } }
function Fail($msg) { Write-Host "LOI: $msg" -ForegroundColor Red; exit 1 }

Write-Host "LUU Y: deploy code v66 XONG moi chay supabase-v66.sql (chay nguoc se chan tao PO)." -ForegroundColor Yellow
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
$tmp = Join-Path $env:TEMP ("3a-v66-" + [guid]::NewGuid().ToString('N'))
Expand-Archive -Path $Zip -DestinationPath $tmp
$src = Join-Path $tmp '3A-CRM-v66'
$manifestPath = Join-Path $src 'manifest-v66.txt'
if (-not (Test-Path $manifestPath)) { Remove-Item -Recurse -Force $tmp; Fail "Zip khong dung ban v66 (thieu manifest-v66.txt)" }
$entries = @(Get-Content $manifestPath | Where-Object { $_ -and -not $_.StartsWith('#') } | ForEach-Object {
  $p = $_.Split('|'); [pscustomobject]@{ Path = $p[0]; Base = $p[1]; New = $p[2] }
})
foreach ($e in $entries) { if (-not (Test-Path (Join-Path $src $e.Path))) { Remove-Item -Recurse -Force $tmp; Fail "Zip thieu tep $($e.Path)" } }
Write-Host "Goi v66: $($entries.Count) tep." -ForegroundColor Cyan

# ---- Repo sach (hoac chi con dau vet cua lan cai v66 truoc) ----
$dirty = @(git status --porcelain)
Check "kiem tra trang thai repo"
if ($dirty.Count -gt 0) {
  $branchNow = (git rev-parse --abbrev-ref HEAD).Trim()
  $managed = @($entries | ForEach-Object { $_.Path })
  $paths = $dirty | ForEach-Object { (($_.Substring(3)) -replace '^.* -> ', '').Trim('"') }
  $other = @($paths | Where-Object { $managed -notcontains $_ -and $_ -notmatch '^package-lock\.json$' })
  if ($other.Count -gt 0 -or $branchNow -ne $Branch) {
    Write-Host "LOI: repo dang co thay doi chua commit:" -ForegroundColor Red; $dirty | Select-Object -First 15 | ForEach-Object { Write-Host "  $_" }
    Write-Host "Commit / cat (git stash) cac thay doi do roi chay lai." -ForegroundColor Yellow; Remove-Item -Recurse -Force $tmp; exit 1
  }
  Write-Host "Repo con thay doi tu lan cai v66 truoc (chi cac tep cua goi v66, nhanh v66): khoi phuc ve ban da commit roi cai lai." -ForegroundColor Yellow
  foreach ($e in $entries) {
    git rev-parse --verify --quiet "HEAD:$($e.Path)" | Out-Null
    if ($LASTEXITCODE -eq 0) { git checkout -- $e.Path; Check "khoi phuc $($e.Path)" } elseif (Test-Path $e.Path) { Remove-Item -Force $e.Path }
  }
}

git fetch origin
Check "lay ban moi tu GitHub (git fetch)"
# Goc cua nhanh v66: origin/main neu main da co v65; chua gop v65 thi noi tiep origin/v65
$BaseRef = $null
foreach ($ref in @('origin/main', 'origin/v65')) {
  git rev-parse --verify --quiet "$($ref):$MarkPath" | Out-Null
  if ($LASTEXITCODE -eq 0) {
    $b = (git rev-parse "$($ref):$MarkPath").Trim()
    if ($b -eq $MarkBlob) { $BaseRef = $ref; break }
  }
}
if (-not $BaseRef) { Remove-Item -Recurse -Force $tmp; Fail "Chua thay ban v65 tren GitHub (origin/main va origin/v65 deu chua co). Cai va day v65 truoc." }
if ($BaseRef -eq 'origin/v65') { Write-Host "main chua gop v65: tao v66 noi tiep nhanh v65 (Pull Request v66 se gom ca v65)." -ForegroundColor Yellow }
else { Write-Host "Goc: origin/main (da co v65)." -ForegroundColor Cyan }

git rev-parse --verify --quiet $Branch | Out-Null
if ($LASTEXITCODE -eq 0) {
  git checkout $Branch
  Check "chuyen sang nhanh $Branch"
  git ls-remote --exit-code --heads origin $Branch | Out-Null
  if ($LASTEXITCODE -eq 0) { git merge --ff-only "origin/$Branch"; Check "cap nhat nhanh $Branch tu GitHub (git merge --ff-only)" }
} else {
  git ls-remote --exit-code --heads origin $Branch | Out-Null
  if ($LASTEXITCODE -eq 0) { git checkout -b $Branch --track "origin/$Branch"; Check "lay nhanh $Branch tu GitHub" }
  else { git checkout --no-track -b $Branch $BaseRef; Check "tao nhanh $Branch tu $BaseRef" }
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
  Write-Host "LOI: cac tep sau tren nhanh $Branch da khac ban v65 va khac ban v66 (co the da sua tay). KHONG ghi de gi:" -ForegroundColor Red
  $conflicts | ForEach-Object { Write-Host "  $_" }
  Write-Host "Gui danh sach nay cho 3A de gop thu cong." -ForegroundColor Yellow
  Remove-Item -Recurse -Force $tmp; exit 1
}
Write-Host "Can chep $($todo.Count) tep; $same tep da la ban v66." -ForegroundColor Cyan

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
  if ($h -ne $e.New) { Fail "Tep $($e.Path) sau khi chep khong dung noi dung goi v66 ($h). Chay lai script." }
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
if ($LASTEXITCODE -eq 0) { Write-Host "Khong co gi moi de commit (nhanh $Branch da la ban v66)." -ForegroundColor Yellow }
else {
  git commit -m "v66 (Mua hang PR -> PO -> Nhap kho): trang thai de xuat / PO, tham quyen Phong Mua (han muc, tang gia, gia von, NCC moi, tam ung) + trinh Ban Lanh Dao (hang cho duyet PURCHASE, khong tu duyet), lich su chinh sua, ngay ve goc / hien tai, canh bao Tre X ngay, loc nhanh, nhap kho tung phan; logic thuan lib/domain/purchase.ts; supabase-v66.sql (po_guard, purchaseCfg chi Giam doc ghi)"
  Check "git commit"
}
git push -u origin $Branch
Check "git push"
Write-Host ""
Write-Host "Xong nhanh $Branch. Viec tiep theo (DUNG THU TU):" -ForegroundColor Green
Write-Host "  1. Mo Pull Request tu nhanh $Branch vao main, xem ban Vercel Preview, gop vao main de deploy v66."
Write-Host "  2. SAU KHI v66 da chay tren Vercel (moi nguoi tai lai trang): Supabase > SQL Editor > chay supabase-v66.sql." -ForegroundColor Yellow
Write-Host "     KHONG chay SQL truoc buoc 1: app cu tao PO se bi chan."
Write-Host "  3. Cai dat > Quy trinh & phe duyet > Tham quyen Phong Mua hang: kiem tra han muc, danh sach NCC chuan."
