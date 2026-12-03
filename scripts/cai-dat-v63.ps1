# Cai 3A CRM v63 - AI Copilot Buoc 0: dinh tuyen Skill, doc don cu + moi, tach loi nghiep vu (src/crm/lib/domain),
# Gemini cho toan he thong (Copilot, /api/ai, boc tach anh/PDF, goi y viet tiep, embedding), xac thuc ten mien Zalo OA.
# Nhanh v63, tao tu origin/main (da co v61 - commit 50dde01).
#
# Chay trong terminal VS Code:
#   powershell -ExecutionPolicy Bypass -File "$HOME\Downloads\cai-dat-v63.ps1" -Repo "$HOME\3A"
# Them -BoQuaBuild neu may nay chua co .env.local va build bao thieu bien moi truong (Vercel van build lai).
#
# An toan du lieu:
#  - Dung lai neu repo co thay doi chua commit (tru phan do chinh lan cai v63 truoc de lai, tren nhanh v63).
#  - Chi ghi de tep ma ban tren repo GIONG HET ban goc 50dde01 (hoac da la ban v63). Tep nao da bi sua khac
#    (vd sua tay sau v61) thi dung lai, liet ke ra, KHONG ghi de gi ca.
#  - Kiem tra lai noi dung tung tep sau khi chep; loi o bat ky buoc nao thi dung, chua day gi len GitHub.
# SQL moi: supabase-v63-kb-embed-model.sql (chay tren Supabase SAU ai-copilot.sql). Bien moi truong moi deu tuy chon (xem env.local.example).
param(
  [string]$Zip = "$HOME\Downloads\3A-CRM-v63.zip",
  [string]$Repo = "$HOME\3A",
  [switch]$BoQuaBuild
)
$ErrorActionPreference = 'Stop'
$Branch = 'v63'
$BaseCommit = '50dde01521c2ae13ecb277d538e24d5813eb1db5'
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
$tmp = Join-Path $env:TEMP ("3a-v63-" + [guid]::NewGuid().ToString('N'))
Expand-Archive -Path $Zip -DestinationPath $tmp
$src = Join-Path $tmp '3A-CRM-v63'
$manifestPath = Join-Path $src 'manifest-v63.txt'
if (-not (Test-Path $manifestPath)) { Remove-Item -Recurse -Force $tmp; Fail "Zip khong dung ban v63 (thieu manifest-v63.txt)" }
$entries = @(Get-Content $manifestPath | Where-Object { $_ -and -not $_.StartsWith('#') } | ForEach-Object {
  $p = $_.Split('|'); [pscustomobject]@{ Path = $p[0]; Base = $p[1]; New = $p[2] }
})
foreach ($e in $entries) { if (-not (Test-Path (Join-Path $src $e.Path))) { Remove-Item -Recurse -Force $tmp; Fail "Zip thieu tep $($e.Path)" } }
Write-Host "Goi v63: $($entries.Count) tep." -ForegroundColor Cyan

# ---- Repo sach (hoac chi con dau vet cua lan cai v63 truoc) ----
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
  Write-Host "Repo con thay doi tu lan cai v63 truoc (chi cac tep cua goi v63, nhanh v63): khoi phuc ve ban da commit roi cai lai." -ForegroundColor Yellow
  foreach ($e in $entries) {
    git rev-parse --verify --quiet "HEAD:$($e.Path)" | Out-Null
    if ($LASTEXITCODE -eq 0) { git checkout -- $e.Path; Check "khoi phuc $($e.Path)" } elseif (Test-Path $e.Path) { Remove-Item -Force $e.Path }
  }
}

git fetch origin
Check "lay ban moi tu GitHub (git fetch)"
git merge-base --is-ancestor $BaseCommit origin/main
if ($LASTEXITCODE -ne 0) { Remove-Item -Recurse -Force $tmp; Fail "origin/main chua co ban v61 (commit 50dde01). Gop v61 vao main truoc." }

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
  Write-Host "LOI: cac tep sau tren nhanh $Branch da khac ban goc v61 va khac ban v63 (co the da sua tay). KHONG ghi de gi:" -ForegroundColor Red
  $conflicts | ForEach-Object { Write-Host "  $_" }
  Write-Host "Gui danh sach nay cho 3A de gop thu cong." -ForegroundColor Yellow
  Remove-Item -Recurse -Force $tmp; exit 1
}
Write-Host "Can chep $($todo.Count) tep; $same tep da la ban v63." -ForegroundColor Cyan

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
  if ($h -ne $e.New) { Fail "Tep $($e.Path) sau khi chep khong dung noi dung goi v63 ($h). Chay lai script." }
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
if ($LASTEXITCODE -eq 0) { Write-Host "Khong co gi moi de commit (nhanh $Branch da la ban v63)." -ForegroundColor Yellow }
else {
  git commit -m "v63 (AI Copilot Buoc 0): dinh tuyen Skill co trong so + bo Skill chua co cong cu; listRecordsMerged doc don cu + moi; tach loi nghiep vu sang src/crm/lib/domain; Gemini cho Copilot (thoughtSignature), /api/ai, boc tach anh/PDF, goi y viet tiep, Cai dat AI; embedding OpenAI/Gemini + supabase-v63-kb-embed-model.sql + lenh reembed; /api/ai nhan PDF; xac thuc ten mien Zalo OA (meta + tep HTML)"
  Check "git commit"
}
git push -u origin $Branch
Check "git push"
Write-Host ""
Write-Host "Xong nhanh $Branch. Viec tiep theo:" -ForegroundColor Green
Write-Host "  1. Supabase > SQL Editor: chay supabase-v63-kb-embed-model.sql (sau ai-copilot.sql). Chay lai nhieu lan khong sao."
Write-Host "  2. Vercel > Settings > Environment Variables: them GEMINI_API_KEY (va AI_PROVIDER=gemini neu muon uu tien Gemini khi co nhieu khoa)."
Write-Host "  3. Mo Pull Request tu nhanh $Branch vao main, xem ban Vercel Preview truoc khi gop."
Write-Host "  4. Sau khi trien khai: Zalo for Developers > Xac thuc ten mien (the meta da co tren trang chu; tep zalo_verifier...html o thu muc goc)."
