'use client';

import { type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { Wallet } from 'lucide-react';
import { type Editor, type JSONContent } from '@tiptap/core';
import { createStudioStore, REACTS, WS_TONES } from './core';
import { useDashData } from '../modules/dashboard/exec-dashboard';

// =====================================================================
//  TYPES
// =====================================================================

export type DeptCode = string;

export type Role = 'BOD' | 'MKT_LEAD' | 'DEPT_HEAD' | 'SALES_REP' | 'ACCOUNTANT';

export type Region = 'NORTH' | 'SOUTH';

export type GlobalFilter = { region: 'ALL' | Region; dept: string; brand: string };

/** Mã danh mục động — xem phần DANH MỤC CẤU HÌNH */
export type Segment = string;

export type Tier = string;

export type ProgramType = string;

export type PopType = string;

export type Source =
  | 'WEBSITE_FORM' | 'FACEBOOK_ADS' | 'GOOGLE_ADS' | 'ZALO_OA' | 'HOTLINE'
  | 'EXHIBITION' | 'TECH_SEMINAR' | 'REFERRAL' | 'VENDOR_REFERRAL';

/** NEW -> NURTURE | ROUTED (bước 1: MKT phân phòng) -> ASSIGNED (bước 2: TP chỉ định Sales, SLA 2h)
 *  -> ACCEPTED (khảo sát & lên báo giá, SLA 24h) -> QUOTED -> WON (Chốt đơn) | LOST (Trượt) */
export type LeadStatus = 'NEW' | 'NURTURE' | 'ROUTED' | 'ASSIGNED' | 'ACCEPTED' | 'QUOTED' | 'WON' | 'LOST';

export type LostReason = 'PRICE' | 'SCHEDULE' | 'TECHNICAL' | 'COMPETITOR';

export type ProgramStatus = 'PENDING_INTERNAL' | 'PENDING_VENDOR' | 'APPROVED' | 'CLAIMING' | 'CLOSED' | 'REJECTED' | 'CANCELLED';

export type Verification = 'PENDING' | 'VERIFIED' | 'REJECTED';

export type Module = 'home' | 'contacts' | 'warehouse' | 'overview' | 'tasks' | 'leads' | 'customers' | 'jobs' | 'projects' | 'products' | 'supply' | 'claims' | 'production' | 'install' | 'inventory' | 'cashbook' | 'staff' | 'docs' | 'reports' | 'settings' | 'messages' | 'zalo' | 'marketing' | 'mktbudget' | 'sales' | 'accounting';

export type Action =
  | 'sale.create' | 'sale.approve' | 'sale.viewAll' | 'customer.delete' | 'customer.viewAll' | 'lead.viewAll' | 'job.delete' | 'production.delete' | 'install.delete'
  | 'sale.manage' | 'sale.delete' | 'sale.docs' | 'sale.info'
  | 'lead.create' | 'lead.route' | 'lead.assign' | 'lead.accept' | 'customer.edit' | 'docs.manage'
  | 'program.create' | 'program.approveInternal' | 'program.vendorDecision'
  | 'claim.uploadPop' | 'claim.verify' | 'claim.submit' | 'claim.accounting'
  | 'project.update' | 'price.request' | 'price.decide' | 'settings.edit'
  | 'mdf.margin' | 'po.manage' | 'stock.deliver' | 'stock.release'
  // v66: tạo đề xuất mua hàng (Phòng Mua = po.manage)
  | 'po.request'
  // v67: tạo / xác nhận / hủy lệnh chuyển đổi (hoàn thành do Thủ kho)
  | 'conversion.manage'
  | 'price.viewCost' | 'contract.approve' | 'template.manage' | 'activity.approve'
  | 'quote.approve' | 'production.manage' | 'install.manage' | 'data.backup' | 'security.manage'
  | 'job.manage' | 'receipt.confirm' | 'priceList.manage' | 'stock.manage' | 'cash.manage' | 'feed.moderate' | 'feed.poll' | 'stock.voucher' | 'stock.approve' | 'zalo.reply' | 'zalo.assign' | 'mkt.manage'
  // v58 Kế toán: xem sổ / ghi sổ (xuất hóa đơn, khóa kỳ, số dư đầu kỳ)
  | 'acct.view' | 'acct.post';

export type Tone = 'muted' | 'orange' | 'teal' | 'red' | 'blue';

export type BoqStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'DONE';

export type FundCode = 'MDF' | 'CS';

/** Hình thức quyết toán với 3M: khoán theo hoạt động (giữ thặng dư) hoặc hoàn ứng theo chi phí thực tế (không giữ thặng dư) */
export type Settlement = 'LUMP_SUM' | 'ACTUAL_COST';

export type SurplusAllocation = 'COMPANY_PROFIT' | 'REINVEST';

/** Dòng đối soát 2 tầng: mức 3M duyệt cho hạng mục và chi phí thực trả nhà cung cấp */
export type CostLine = { id: string; item: string; supplier: string; approved: number; actual: number; invoiceNo?: string };

/** basePrice: giá bán lẻ; dealerPrice: giá đại lý; projectPrice: giá dự án M&E; costPrice: giá vốn nhập Hãng (chỉ TP / BOD xem) */
export type SkuItem = { sku: string; name: string; brand: string; category: string; unit: string; minStock: number; maxStock: number; leadTimeDays: number; stock: number; costPrice: number; basePrice: number; dealerPrice: number; projectPrice: number;
  /** v28: tồn tự do phân bổ ở các kho KHÔNG phải kho tổng; kho tổng = stock − tổng các kho khác (luôn khớp tổng cũ) */
  whStock?: Record<string, number>;
  /** v28: ngừng kinh doanh (ẩn khỏi danh mục, giữ lịch sử) */
  archived?: boolean;
  /** v55.3: trường tùy chỉnh do 3A định nghĩa (entity 'product') */
  cf?: Record<string, CfVal>;
  /** v28b: thông tin bổ sung (tùy chọn) */
  vatPct?: number; supplier?: string; origin?: string; image?: string;
  /** v29: tài liệu sản phẩm (catalogue, datasheet, CO/CQ) */
  docs?: ChatFile[];
  /** v67: định mức vật tư 1 cấp (vật tư cấu thành trực tiếp cho 1 đơn vị sản phẩm), người / lúc sửa gần nhất */
  bom?: BomLine[]; bomAt?: number; bomBy?: string };

/** v67: một dòng định mức: mã vật tư (SKU trong danh mục) và số lượng cho 1 đơn vị sản phẩm */
export type BomLine = { sku: string; qty: number; note?: string };

// ---------------- v67: Lệnh chuyển đổi / tách–ghép sản phẩm ----------------
/** Thao tác trên lệnh (lib/domain/conversion.ts kiểm tra trạng thái, quyền; App áp vào tồn kho / phiếu kho / giữ chỗ) */
export type ConvAct =
  | { type: 'CONFIRM'; createPr: boolean }
  | { type: 'CREATE_PR' }
  | { type: 'TOP_UP' }
  | { type: 'START' }
  | { type: 'COMPLETE'; surplus: { sku: string; actual: number; cls: ConvSurplusClass }[]; usedWhId?: string }
  | { type: 'CANCEL'; reason: string }
  | { type: 'DELETE' }
  | { type: 'UPDATE_COST' };

export type ConvStatus = 'DRAFT' | 'WAITING_MATERIAL' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

/** Nhóm chênh lệch: thừa (nhập lại sau khi tháo), thiếu – đủ tồn (lấy từ kho), thiếu – không đủ tồn (phần thiếu đề xuất mua), không đổi */
export type ConvGroup = 'SURPLUS' | 'FROM_STOCK' | 'PURCHASE' | 'SAME';

/** Phân loại vật tư thừa khi hoàn thành: nhập lại hàng mới / nhập kho hàng tháo máy / hao hụt (không cộng tồn) */
export type ConvSurplusClass = 'NEW' | 'USED' | 'SCRAP';

/** Một dòng vật tư của lệnh: SL theo định mức nguồn / đích (cho 1 SP), chênh lệch cả lệnh (× N), khả dụng lúc tính, lấy từ kho, cần mua */
export type ConvLine = { sku: string; srcQty: number; tgtQty: number; delta: number; available: number; qtyFromStock: number; qtyToPurchase: number; group: ConvGroup; unitCost: number };

export type ConversionOrder = {
  id: string; code: string; status: ConvStatus;
  /** Kho thực hiện = kho tổng (giữ chỗ chỉ có ở kho tổng) */
  whId: string;
  sourceSku: string; targetSku: string; qty: number;
  /** Chi phí nhân công cả lệnh (đ) */
  laborCost: number; note?: string;
  /** Tạo từ đơn bán: dòng hàng thiếu cần bù */
  salesOrderId?: string; salesLineId?: string;
  /** Bản chốt lúc xác nhận lệnh (nháp: tính trực tiếp theo tồn hiện tại) */
  lines: ConvLine[];
  /** Giá vốn dự kiến (theo giá vốn chuẩn từng mã lúc chốt) */
  sourceUnitCost: number; targetUnitCost: number;
  /** Đề xuất mua hàng sinh từ lệnh */
  prIds?: string[];
  requestedBy: string; createdAt: number;
  confirmedAt?: number; confirmedBy?: string; startedAt?: number; startedBy?: string; readyAt?: number;
  completion?: {
    at: number; by: string; targetUnitCost: number; scrapValue: number; usedWhId?: string; voucherIds: string[];
    surplus: { sku: string; planned: number; actual: number; cls: ConvSurplusClass }[];
    /** Giá vốn bình quân gợi ý cho SP đích (tồn cũ × giá vốn cũ + N × giá vốn mới) / (tồn cũ + N) */
    avgCostSuggest?: number; costUpdatedAt?: number; costUpdatedBy?: string;
    /** Giám đốc tự xác nhận lệnh mình tạo (ghi nhật ký) */
    selfLog?: string;
  };
  cancelReason?: string; cancelledBy?: string; cancelledAt?: number;
};

/** v28b: phiếu kho có duyệt (nhập / xuất / chuyển / kiểm kho) */
export type VoucherType = 'IN' | 'OUT' | 'TRANSFER' | 'COUNT';

export type VoucherStatus = 'PENDING' | 'DONE' | 'CANCELLED';

export type SvLine = { sku: string; qty: number; price?: number; system?: number; diff?: number;
  /** v49: dòng của đơn bán; req = số yêu cầu (phiếu xuất) hoặc tối đa được trả (phiếu nhập trả); held = phần lấy từ hàng giữ chỗ theo PO */
  lineId?: string; req?: number; held?: number };

export type StockVoucher = { id: string; code: string; type: VoucherType; status: VoucherStatus; date: string; whId: string; toWhId?: string; reason: string; partner?: string; ref?: string; note?: string; lines: SvLine[]; requestedBy?: string; approvedBy?: string; approvedAt?: number; cancelledBy?: string; cancelReason?: string; createdAt: number;
  /** v49: phiếu xuất / nhập trả gắn với đơn bán */
  saleId?: string;
  /** v67: phiếu sinh khi hoàn thành lệnh chuyển đổi (chỉ xem ở Kho, không hủy lẻ) */
  convId?: string };

/** v28: danh mục kho (đa kho) */
export type WarehouseInfo = { id: string; code: string; name: string; address: string; managerId?: string; active: boolean; main?: boolean };

// ---------------- Bộ sinh báo giá & hợp đồng theo mẫu ----------------
export type TxType = 'DEALER' | 'PROJECT_ME' | 'SUPPLY_INSTALL' | 'RETAIL_CASH' | 'FACTORY' | 'EPC_SUB' | 'FRAMEWORK' | 'SAMPLE' | 'SERVICE' | 'TRADING';

export type PriceTier = 'BASE' | 'DEALER' | 'PROJECT' | 'BOQ';

export type DocTemplate = {
  id: string;
  kind: 'QUOTE' | 'CONTRACT';
  name: string;
  txType: TxType;
  /** Mẫu báo giá: mẫu hợp đồng đi kèm được gợi ý */
  pairId?: string;
  body: string;
  /** Mẫu hợp đồng: số ngày công nợ chuẩn; vượt mức này cần duyệt */
  standardCreditDays: number;
  defaultTier: PriceTier;
  defaultDelivery: string;
  system?: boolean;
  sourceFile?: { name: string; url: string };
  updatedAt: string;
};

/** price = đơn giá chốt; listPrice / discountPct để sửa chiết khấu trên màn soạn */
export type DocLine = { sku: string; name: string; unit: string; qty: number; price: number; listPrice?: number; discountPct?: number; /** v35: dòng do AI bóc tách từ ảnh / PDF */ ai?: boolean; /** v45: ghi chú dòng (tiến độ hàng…) */ note?: string; /** v45: thuế suất riêng của dòng (%), trống = theo VAT chung */ vat?: number };

export type GuaranteeType = 'NONE' | 'PERFORMANCE' | 'ADVANCE' | 'WARRANTY';

export type ComposerForm = {
  txType: TxType;
  quoteTplId: string;
  contractTplId: string;
  tier: PriceTier;
  leadId?: string;
  customerId?: string;
  party: { name: string; taxCode: string; address: string; rep: string; repTitle: string; phone: string; email: string; /** v44: giấy ủy quyền của người ký */ authDoc?: string };
  items: DocLine[];
  vatPct: number;
  delivery: string;
  advancePct: number;
  guaranteeType: GuaranteeType;
  guaranteePct: number;
  warrantyMonths: number;
  creditDays: number;
  paymentMethod: string;
  validDays: number;
  note: string;
  /** v42: lịch thanh toán theo đợt (không bắt buộc) */
  milestones?: PayMilestone[];
  /** v44: nội dung sửa trực tiếp trên bản xem trước (thay cho bản dựng từ mẫu) */
  customHtml?: string;
  /** v44: phạt chậm thanh toán, %/ngày trên số tiền chậm trả (hợp đồng) */
  latePenaltyPct?: number;
  /** v45: 'LINE' = mỗi dòng một thuế suất (cột VAT trên bảng hàng) */
  vatMode?: 'ALL' | 'LINE';
};

export type PayMilestone = { label: string; pct: number; cond: string };

export type GenDocStatus = 'DRAFT' | 'ISSUED' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'SUPERSEDED';

export type GeneratedDoc = {
  id: string;
  quoteCode: string;
  contractCode: string;
  leadId?: string;
  customerId?: string;
  partyName: string;
  form: ComposerForm;
  total: number;
  /** Lý do cần duyệt (điều khoản công nợ đặc biệt...) */
  special: string[];
  status: GenDocStatus;
  /** Dấu vân tay nội dung lúc duyệt: sửa sau duyệt phải duyệt lại */
  fingerprint?: string;
  createdAt: string;
  createdBy?: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectNote?: string;
  quoteId?: string;
  submittedAt?: number;
  /** Nhóm phiên bản của cùng một hợp đồng và số phiên bản (v1, v2...) */
  groupId?: string;
  version?: number;
  exports: { kind: 'QUOTE' | 'CONTRACT'; format: 'PDF' | 'WORD'; at: string; by?: string }[];
};

export type ShipMode = 'SEA' | 'AIR' | 'ROAD';

export type ShipmentStatus = 'PLANNED' | 'IN_TRANSIT' | 'ARRIVED' | 'RECEIVED';

/** Giữ chỗ hàng cho dự án (lead) hoặc khách hàng; phần còn lại nhập tồn kho tự do */
export type PoAllocation = { kind: 'LEAD' | 'CUSTOMER'; refId: string; qty: number };

export type PoLine = { sku: string; qty: number; unitPrice: number; allocations: PoAllocation[] };

/** Phân bổ của một đợt được chốt lại tại thời điểm nhập kho (không tính lại về sau) */
export type AllocSnapshot = { sku: string; reserved: PoAllocation[]; free: number };

export type Shipment = { id: string; code: string; mode: ShipMode; docNo: string; etd?: string; eta: string; status: ShipmentStatus; receivedAt?: string; lines: { sku: string; qty: number }[]; allocSnapshot?: AllocSnapshot[] };

/**
 * Hàng giữ chỗ đang nằm trong kho cho một dự án / khách hàng.
 * HELD -> (xuất giao) DELIVERED | (dự án Trượt / yêu cầu trả) PENDING_RELEASE -> (TP/BOD xác nhận) RELEASED hoặc chuyển đích
 */
export type ReservationStatus = 'HELD' | 'PENDING_RELEASE' | 'DELIVERED' | 'RELEASED';

/** Đích giữ chỗ: dự án (lead), khách hàng, v67: lệnh chuyển đổi (refId = mã lệnh; do lệnh tự giữ / nhả / tiêu hao) */
export type ResKind = PoAllocation['kind'] | 'CONVERSION';

export type StockReservation = {
  id: string; sku: string; kind: ResKind; refId: string; qty: number; delivered: number;
  poId?: string; shipmentId?: string; receivedAt: string; status: ReservationStatus;
  releaseRequest?: { at: string; by?: string; reason: string };
};

export type StockMoveType = 'RECEIVE_FREE' | 'RECEIVE_RESERVED' | 'DELIVER' | 'RELEASE' | 'TRANSFER' | 'RESERVE_FROM_STOCK' | 'WH_TRANSFER' | 'ISSUE' | 'ADJUST';

export type StockMove = { id: string; at: string; sku: string; type: StockMoveType; qty: number; kind?: ResKind; refId?: string; poId?: string; by?: string; note: string; fromWh?: string; toWh?: string };

export type PoPurpose = 'PROJECT' | 'STOCK' | 'MIXED';

/** v46: đơn bán. SKU: hàng trong kho hàng hóa; ITEM: vật tư (xưởng); MAKE: hàng cần gia công (tạo lệnh sản xuất); FREE: dòng tự nhập, không trừ kho */
export type SaleLineKind = 'SKU' | 'ITEM' | 'MAKE' | 'FREE';

export type SaleLine = { id: string; kind: SaleLineKind; ref?: string; name: string; unit: string; qty: number; price: number; discountPct: number; vat: number; note?: string;
  /** v53: trường tùy chỉnh trên dòng hàng (chỉ ghi chú, không tính tiền) */
  cf?: Record<string, CfVal> };

export type SalePay = 'CASH' | 'BANK' | 'PARTIAL' | 'CREDIT';

export type SaleDelivery = 'PICKUP' | 'DELIVER' | 'CARRIER';

export type SaleStatus = 'PENDING' | 'SHIPPING' | 'DONE' | 'CANCELLED';

/** Tiền khách trả cho đơn: chỉ tính vào công nợ khi kế toán đã xác nhận (tự sinh phiếu thu quỹ) */
export type SalePayment = { id: string; amount: number; method: 'CASH' | 'BANK'; at: number; by?: string; confirmed?: boolean; confirmedBy?: string; confirmedAt?: number;
  /** v50: ngày chứng từ, người nộp, ghi chú, số hóa đơn gắn kèm; refund = hoàn tiền cho khách (amount âm) */
  date?: string; payer?: string; note?: string; invNo?: string; refund?: boolean };

export type SalePayExtra = Partial<Pick<SalePayment, 'date' | 'payer' | 'note' | 'invNo' | 'refund'>>;

export type SaleNote = { id: string; by?: string; at: number; text: string };

export type SalesOrder = {
  id: string; code: string; createdAt: number; date: string;
  /** COUNTER: lên đơn trực tiếp; QUOTE: tự tạo khi báo giá được ghi nhận chốt */
  source: 'COUNTER' | 'QUOTE'; quoteId?: string; leadId?: string;
  customerId?: string; customer: string; phone?: string; taxCode?: string; address?: string;
  lines: SaleLine[]; pay: SalePay; creditDays: number; payments: SalePayment[];
  delivery: SaleDelivery; whId: string; deliverAt?: string; invoice: boolean; shipFee?: number; note?: string;
  status: SaleStatus; by?: string;
  issuedAt?: number; issuedBy?: string; issueRefs?: string[]; doneAt?: number; cancelReason?: string; cancelledAt?: number;
  /** Phiếu đặt hàng / lệnh sản xuất sinh từ đơn; đơn tách phần giao sau */
  poIds?: string[]; woId?: string; splitFrom?: string;
  /** v48: duyệt đơn (giảm giá / vượt hạn mức nợ) và yêu cầu xuất kho chờ Thủ kho / Kế toán */
  approval?: { status: 'PENDING' | ApprovalDecision; reasons: string[]; requestedAt: number; requestedBy?: string; decidedBy?: string; decidedAt?: number; note?: string; /** v50: đơn trong ngưỡng: người lên đơn / quản lý bấm duyệt */ self?: boolean };
  issueRequest?: { by: string; at: number };
  /** v49: số đã xuất / đã trả theo từng dòng (cập nhật khi kho duyệt phiếu), yêu cầu xuất hóa đơn gửi kế toán */
  issuedQ?: Record<string, number>; returnedQ?: Record<string, number>; invReqs?: SaleInvReq[];
  /** v50: nguồn đơn hàng, nguồn chứng từ (PO / hợp đồng), người nhận hàng, trao đổi trên đơn */
  origin?: string; docRef?: string; receiver?: string; notes?: SaleNote[];
  /** v61: liên hệ của khách ghi trên đơn (sửa được cho riêng đơn, `phone` là điện thoại khách), điện thoại người nhận hàng,
   *  phòng ban phụ trách đơn (mặc định theo người thực hiện), người được thêm vào đơn để cùng theo dõi (thấy đơn dù ngoài phạm vi) */
  email?: string; contact?: string; recvPhone?: string; dept?: string; watchers?: string[];
  /** v53: trường tùy chỉnh do 3A định nghĩa (theo mã lưu trữ), tệp đính kèm của đơn */
  cf?: Record<string, CfVal>; files?: SaleFile[];
  /** v57a: bước quy trình theo ngành (workflowStates của hồ sơ ngành) và lịch sử chuyển bước. Không đổi trạng thái kế toán / kho của đơn */
  wf?: string; wfLog?: { from?: string; to: string; by?: string; at: number }[];
};

export type SaleInvReq = { id: string; at: number; by?: string; amount: number; note?: string; status: 'PENDING' | 'DONE' | 'REJECTED'; no?: string; doneBy?: string; doneAt?: number; why?: string;
  /** v51: thông tin người mua và hàng hóa ghi trên hóa đơn (tên hàng có thể đổi) */
  buyer?: SaleInvBuyer; items?: SaleInvItem[] };

export type SaleInvBuyer = { name: string; taxCode?: string; noTax?: boolean; address: string; email: string; buyerName?: string };

/** v58: trạng thái yêu cầu xuất hóa đơn (bảng riêng invoiceRequests). ISSUED = đã xuất; CANCELLED = hóa đơn đã xuất bị hủy */
export type InvReqStatus = 'PENDING' | 'ISSUED' | 'REJECTED' | 'CANCELLED';

/** v58: hóa đơn điện tử đã xuất (ghi tay số / ký hiệu / ngày; tệp PDF / XML ở kho riêng crm-attach) */
export type InvoiceInfo = { no: string; series?: string; date: string; form?: string; lookupCode?: string };

/**
 * v58: yêu cầu xuất hóa đơn — mỗi yêu cầu 1 dòng (KEYED_COLLS). id trùng id phiếu trong SalesOrder.invReqs (bản cũ giữ đọc ngược).
 * amount = tiền hàng chưa thuế, vat = thuế GTGT, total = tổng thanh toán trên hóa đơn
 */
export type InvoiceReq = {
  id: string; code: string; saleId: string; saleCode: string; customerId?: string;
  buyer?: SaleInvBuyer; items?: SaleInvItem[]; amount: number; vat: number; total: number; note?: string;
  status: InvReqStatus; invoice?: InvoiceInfo; files?: SaleFile[];
  requestedBy?: string; requestedAt: number; decidedBy?: string; decidedAt?: number; reason?: string;
  /** Giám đốc tự xuất hóa đơn cho yêu cầu của chính mình (ngoại lệ v46, có ghi log) */
  selfLog?: string;
  /** hủy hóa đơn: người, lúc, lý do; hóa đơn thay thế trỏ về hóa đơn bị thay */
  cancelledBy?: string; cancelledAt?: number; replaces?: string;
  /** chuyển từ SalesOrder.invReqs (bản trước v58) */
  legacy?: boolean;
};

/** v58: một dòng bút toán (Nợ / Có cùng số tiền) */
export type JEntryLine = { dr: string; cr: string; amount: number; desc?: string };

/** v58: nguồn bút toán. CE phiếu quỹ, SV phiếu kho bán, SVC doanh thu hàng không qua kho, INV hóa đơn (ghi doanh thu khi xuất hóa đơn), REV bút toán đảo */
export type JSrc = 'CE' | 'SV' | 'SVC' | 'INV' | 'REV';

/**
 * v58: bút toán đã ghi sổ — mỗi chứng từ 1 bút toán nhiều dòng, lưu thật, không sửa đè (KEYED_COLLS).
 * id xác định theo nguồn: CE:<phiếu quỹ>, SV:<phiếu kho>, SVC:<đơn>, INV:<yêu cầu hóa đơn>; bản ghi lại sau khi nguồn đổi thêm ~2, ~3…; đảo: REV:<id gốc>
 */
export type JEntry = {
  id: string; date: string; period: string; event: AcctEvent | 'REVERSAL'; src: JSrc; srcId: string; saleId?: string; ref: string; desc: string;
  lines: JEntryLine[]; total: number; sig: string;
  postedBy?: string; postedAt: number;
  reverses?: string; reversedBy?: string; reversedAt?: number;
};

/** v58: thời điểm ghi nhận doanh thu */
export type RevenueAt = 'ON_DELIVERY' | 'ON_INVOICE';

/** v58: số dư đầu kỳ khi bắt đầu ghi sổ (dương = dư Nợ, âm = dư Có) */
export type AcctOpening = { date: string; bal: Record<string, number>; source: 'CONVERT' | 'MANUAL'; by?: string; at: number };

export type SaleInvItem = { lineId: string; name: string; unit: string; qty: number; amount: number; vat: number };

export type VendorPO = { id: string; code: string; vendor: string; orderDate: string; expectedDate: string; purpose: PoPurpose; note: string; lines: PoLine[]; shipments: Shipment[]; createdBy?: string; cancelled?: boolean } & PoFlow;

// ---------------- v66: Đề xuất mua hàng → PO → nhập kho ----------------
/**
 * Trạng thái đề xuất / PO. PO tạo trước v66 không có `status` (đặt luôn, không qua duyệt): trạng thái suy ra từ đợt hàng
 * (lib/domain/supply.ts poStatusOf) và giữ nguyên dữ liệu cũ.
 */
export type PoStatus = 'DRAFT' | 'PENDING_PURCHASING' | 'PURCHASING_REVIEW' | 'PENDING_BOD' | 'APPROVED_ORDERED' | 'PARTIAL_RECEIVED' | 'COMPLETED' | 'REJECTED' | 'CANCELLED';

/** Trường Phòng Mua sửa được trước khi đặt hàng (mỗi lần sửa ghi 1 dòng lịch sử) */
export type PoRevField = 'vendor' | 'unitPrice' | 'qty' | 'line' | 'paymentTerms' | 'advancePct' | 'etaOriginal';

export type PoRevision = { at: number; by: string; field: PoRevField; sku?: string; oldValue: string | number | null; newValue: string | number | null; reason: string };

/** Một lần dời ngày hàng về sau khi đã đặt (etaOriginal giữ nguyên) */
export type PoEtaChange = { at: number; by: string; from: string; to: string; reason: string };

/** Báo giá NCC để so sánh (tệp nằm ở kho riêng crm-attach, PO chỉ giữ đường dẫn) */
export type PoQuote = { id: string; vendor: string; amount: number; leadDays?: number; note?: string; file?: { name: string; url: string; path?: string; size: number } };

/** Phần luồng duyệt của PO (mọi trường tùy chọn: PO cũ không có) */
export type PoFlow = {
  status?: PoStatus;
  /** Người đề xuất, lúc gửi; ngày cần hàng; liên kết đơn bán / dự án (lead) */
  requestedBy?: string; requestedAt?: number; neededBy?: string; salesOrderId?: string; projectId?: string;
  /** v67: đề xuất mua vật tư cho lệnh chuyển đổi (hàng về được giữ chỗ ngay cho lệnh) */
  conversionOrderId?: string;
  /** Người Phòng Mua nhận xử lý */
  buyerId?: string; takenAt?: number;
  paymentTerms?: string; advancePct?: number;
  /** Ngày về dự kiến chốt lúc đặt hàng (không ghi đè); ngày về hiện tại + lịch sử dời */
  etaOriginal?: string; etaCurrent?: string; etaHistory?: PoEtaChange[];
  revisions?: PoRevision[];
  quotes?: PoQuote[]; quoteNote?: string;
  /** Lúc trình Ban Lãnh Đạo: người trình, tổng tiền, lý do vượt thẩm quyền */
  routing?: { at: number; by: string; total: number; reasons: string[] };
  approvedBy?: string; approvedAt?: number;
  /** Giám đốc duy nhất tự duyệt đơn mình đề xuất / đã sửa giá, NCC: bắt buộc ghi nhật ký */
  selfLog?: string;
  returnReason?: string; rejectReason?: string; rejectedBy?: string; cancelReason?: string; cancelledBy?: string; closedShortReason?: string; decidedAt?: number;
};

/** Phần sửa được của đề xuất (form tạo / sửa) */
/** v69 loại chứng từ xóa được ở Chế độ thử nghiệm (đợt 1: Mua hàng, Kho, Chuyển đổi) */
/** v71 thêm: 'cash' (phiếu quỹ kèm các phiếu đảo của nó), 'commission' (id = mã đơn xưởng: hoàn chi hoa hồng), 'books' (đặt lại sổ kế toán: xóa bút toán, bỏ ngày ghi sổ / số dư đầu / khóa kỳ) */
export type TestKind = 'po' | 'conversion' | 'voucher' | 'cash' | 'commission' | 'books';

export type PoEditable = Pick<VendorPO, 'vendor' | 'lines' | 'purpose' | 'note' | 'neededBy' | 'salesOrderId' | 'projectId' | 'paymentTerms' | 'advancePct' | 'etaOriginal' | 'quotes' | 'quoteNote'>;

/** Thao tác trên đề xuất / PO (lib/domain/purchase.ts applyPoAction kiểm tra quyền, trạng thái, thẩm quyền) */
export type PoAct =
  | { type: 'SUBMIT' } | { type: 'WITHDRAW' } | { type: 'TAKE' }
  | { type: 'EDIT'; patch: PoEditable; reason: string }
  | { type: 'APPROVE' } | { type: 'SUBMIT_BOD' } | { type: 'RECALL'; reason: string }
  /** Ban Lãnh Đạo quyết định (chỉ gọi từ hàng chờ duyệt, sau khi bộ máy quy trình xác nhận người duyệt) */
  | { type: 'BOD_APPROVE' } | { type: 'BOD_RETURN'; reason: string } | { type: 'BOD_REJECT'; reason: string }
  | { type: 'REJECT'; reason: string } | { type: 'CANCEL'; reason: string }
  | { type: 'ETA'; to: string; reason: string } | { type: 'CLOSE_SHORT'; reason: string };

/** Thẩm quyền Phòng Mua (Cài đặt › Quy trình & phê duyệt). Vượt một điều kiện thì phải trình Ban Lãnh Đạo */
export type PurchaseCfg = {
  /** Tổng giá trị đơn từ mức này trở lên */ limit: number;
  /** Đơn giá tăng hơn % so với lần mua gần nhất cùng SKU */ priceUpPct: number;
  /** Tạm ứng cho NCC hơn % giá trị đơn */ advancePct: number;
  /** Kiểm tra NCC mới / ngoài danh sách chuẩn */ checkNewVendor: boolean;
  /** Kiểm tra đơn giá vượt giá vốn chuẩn của SKU */ checkCost: boolean;
  approvedVendors: string[];
  updatedBy?: string; updatedAt?: number;
};

export type QuoteStatus = 'SENT' | 'REVISED' | 'ACCEPTED' | 'REJECTED';

export type ApprovalLevel = 'AUTO' | 'HEAD' | 'BOD';

/** Trạng thái quan hệ khách hàng */
export type CustomerStatus = 'PROSPECT' | 'INTERESTED' | 'FOLLOW' | 'ACTIVE';

export type DateRange = { from: string; to: string };

// ---------------- v52: Thiết kế giao diện (Page Builder) ----------------
/** Trang dựng được bằng khối. Bản 1: Tổng quan */
export type LPage = 'home' | 'desk' | 'reports' | 'sale-detail' | 'sale-list' | 'sale-form' | 'customer-list' | 'customer-detail' | 'lead-list' | 'lead-detail' | 'customer' | 'claim'
  /** v56.2: 3 bước của bảng trượt Nhiệm vụ nội dung (Auto Content) */
  | 'content-step-1' | 'content-step-2' | 'content-step-3';

/** v55.3 Đối tượng CRM có trường tùy chỉnh / trang thiết kế: đơn bán, khách hàng, lead, sản phẩm */
export type CfEntity = 'sale' | 'customer' | 'lead' | 'product' | 'content_task';

/**
 * Loại khối. 'K-Order-Info' là tên cũ (v53–v55.1) của khối Chi tiết bản ghi: chỉ còn để đọc bố cục cũ,
 * lMigrate tự đổi thành 'K-RecordDetail'.
 */
export type LBlockType = 'K-Stat-Simple' | 'K-Chart-Line' | 'K-Table-Compact' | 'K-Text' | 'K-Icons'
  | 'K-Order-Info' | 'K-Order-Lines' | 'K-Order-Flow' | 'K-Order-Pay' | 'K-Order-Profit' | 'K-Order-Debt' | 'K-Order-Log' | 'K-Order-Ship' | 'K-Order-Files'
  | 'K-Button' | 'K-Filter' | 'K-Tabs' | 'K-Target' | 'K-Divider' | 'K-Spacer' | 'K-SaleList'
  | 'K-RecordDetail' | 'K-RecordForm' | 'K-RecordList'
  // v57a khối chuyên ngành (quy trình theo ngành, bảng giai đoạn, lịch tài nguyên, công đoạn, bán nhanh)
  | 'K-WorkflowHeader' | 'K-StageBoard' | 'K-ResourceCalendar' | 'K-ChecklistTracker' | 'K-QuickPOS'
  // v57b khung linh hoạt (xếp hàng / cột) và khung tự do (đặt tự do, neo cạnh) có gắn dữ liệu
  | 'K-FlexContainer' | 'K-FreeformBox';

/**
 * v55.2 Cấp 2 — vị trí một trường trong khối Form / Chi tiết bản ghi. Định nghĩa trường (CfDef hoặc trường gốc) tách riêng;
 * bỏ trường khỏi bố cục chỉ ẩn hiển thị, không xóa giá trị cf[fieldKey] trong bản ghi.
 */
export type LFieldItem = {
  id: string;
  /** Trường gốc ('customer', 'code'…) hoặc trường tùy chỉnh 'cf:<key>' */
  fieldKey: string;
  /** Độ rộng trên lưới 12 cột (màn rộng); màn hẹp tự giãn */
  colSpan: number;
  labelOverride?: string;
  placeholder?: string;
  readOnly?: boolean;
  /** Bỏ trống = theo định nghĩa trường */
  requiredOverride?: 'NONE' | 'SAVE' | 'APPROVE';
  helpText?: string;
};

/** v55.2 Nhóm trường trong khối Form / Chi tiết bản ghi */
export type LSection = { id: string; title: string; /** số cột gợi ý: trường mới thả vào nhận độ rộng 12 / cols */ cols: 1 | 2 | 3 | 4; collapsedByDefault?: boolean; fields: LFieldItem[] };

/** v54: kiểu khối text */
export type LTextKind = 'title' | 'heading' | 'para' | 'label' | 'info' | 'note' | 'warn' | 'quote';

/** v54: hành động của nút: chung (mọi trang) + riêng từng trang */
export type LBtnAct = LIconAct | 'go' | 'link' | 'targets' | 'excel' | 'new';

export type LBtn = { id: string; icon: string; label: string; style: 'icon' | 'ghost' | 'primary' | 'text'; act: LBtnAct; arg?: string; /** v54.1 màu nút (bảng màu hoặc #mã) */ tone?: string };

/** v54.1 kiểu dáng chung của khối. Màu: khóa bảng màu hệ thống (fg, accent, success…) hoặc #rrggbb */
export type LStyle = {
  fs?: 'sm' | 'md' | 'lg' | 'xl'; color?: string;
  bg?: string; bgA?: 'soft' | 'mid' | 'solid';
  bd?: string; bdS?: 'solid' | 'dashed' | 'dotted'; bdW?: 1 | 2 | 3;
  r?: 'none' | 'sm' | 'md' | 'lg' | 'xl'; sh?: 'none' | 'sm' | 'md' | 'lg';
  tSize?: 'sm' | 'md' | 'lg' | 'xl'; tColor?: string; tW?: 'normal' | 'medium' | 'bold';
};

/** v53: nút của khối Nút biểu tượng */
export type LIconAct = 'back' | 'prev' | 'next' | 'print' | 'download' | 'upload' | 'menu';

/** v53: trạng thái đơn dùng cho điều kiện hiện khối (trang đơn hàng) */
export type LStage = 'APPROVAL' | 'ISSUE' | 'PAY' | 'CANCEL' | 'DONE';

export type LDevice = 'lg' | 'md' | 'sm';

export type LPos = { x: number; y: number; w: number; h: number };

export type LDataset = 'sales' | 'leads' | 'customers' | 'cash' | 'mdf';

export type LPeriod = 'month' | 'quarter' | 'year' | 'last30' | 'inherit' | 'all';

export type LAgg = 'sum' | 'count' | 'avg';

export type LBlockCfg = {
  title: string; ds: LDataset; filter?: string; open?: boolean;
  /** Chỉ số: chỉ tiêu ('count' = số bản ghi), cách tính, kỳ, so sánh kỳ trước */
  field?: string; agg?: LAgg; period?: LPeriod; compare?: boolean;
  /** Biểu đồ đường: tối đa 2 đường, số tháng */
  series?: string[]; months?: number;
  /** Bảng thu gọn: danh sách các cột / nhóm theo một chiều; số dòng */
  mode?: 'rows' | 'group'; group?: string; cols?: string[]; sort?: string; limit?: number;
  /** v53 bảng: cột STT; trên điện thoại hiện dạng thẻ (mặc định) hoặc bảng */
  stt?: boolean; smView?: 'card' | 'table';
  /** v53 Khối text: nội dung gọn (**đậm**, *nghiêng*, dòng "- " là danh sách, "## " là tiêu đề nhỏ, [chữ](https://…)), kiểu khung, ẩn tiêu đề */
  text?: string; tone?: 'plain' | 'note' | 'warn'; hideTitle?: boolean;
  /** v53 Nút biểu tượng: các nút theo thứ tự, căn trái / phải */
  icons?: LIconAct[]; align?: 'left' | 'center' | 'right';
  /** v54 Khối text: kiểu, dòng phụ, cỡ chữ, có khung */
  kind?: LTextKind; sub?: string; size?: 'sm' | 'md' | 'lg' | 'xl'; frame?: boolean;
  /** v54.1 kiểu dáng chung; màu 2 đường biểu đồ; bảng: sọc xen kẽ, mật độ dòng, nền dòng tiêu đề; kiểu thanh tab */
  st?: LStyle; colors?: string[]; zebra?: boolean; dense?: 'sm' | 'md' | 'lg'; thBg?: boolean; tabStyle?: 'line' | 'pill' | 'chip';
  /** v54.1 Khối Bảng (Danh sách đơn hàng): nguồn, tiêu đề, ô tìm kiếm, kỳ mặc định, bộ lọc, nút đầu bảng, dòng tổng, STT, ô chọn dòng, số dòng / trang */
  src?: 'sale'; head?: string; hideHead?: boolean; search?: boolean; ph?: string; sIn?: string[]; per0?: string; hidePer?: boolean;
  fltOff?: string[]; hbOff?: string[]; sumRow?: boolean; sumOff?: string[]; pick?: boolean; size0?: number;
  /** v54 Nút / Icon */
  buttons?: LBtn[];
  /** v54 Tab: danh sách tab; khối thuộc tab nào (không đặt = hiện ở mọi tab) */
  tabs?: { id: string; label: string }[]; tab?: string;
  /** v54 Bộ lọc chung: các kỳ cho chọn, hiện so kỳ trước, hiện lọc phòng */
  periods?: DashPeriod[]; showCompare?: boolean; showDept?: boolean;
  /** v53 trang nghiệp vụ: thứ tự trường / cột (fields), trường / cột đang tắt (off), số cột trường của khối Thông tin */
  fields?: string[]; off?: string[]; gridCols?: 2 | 3 | 4;
  /** v53: chỉ hiện khi đơn ở các trạng thái / với các vai trò (rỗng = luôn hiện) */
  stages?: LStage[]; roles?: Role[];
  /** v55.2 khối Form / Chi tiết bản ghi: loại bản ghi, các nhóm trường. Trường bị bỏ khỏi bố cục ghi ở `off` (không tự thêm lại) */
  entity?: CfEntity; sections?: LSection[];
  /** v56.2 khối Form của Nhiệm vụ nội dung: bước 1 / 2 / 3 (trường khóa và trường mới theo cờ "Form" chỉ tự vào Bước 1) */
  step?: 1 | 2 | 3;
  /** v57a khoảng cách & khung của khối (máy tính); ghi đè riêng cho máy tính bảng / điện thoại */
  sp?: LSpace; resp?: Partial<Record<'md' | 'sm', LSpace>>;
  /** v57a chiều cao theo nội dung (lưới 8px, trang tổng hợp): khối tự cao theo nội dung, khối bên dưới tự dời xuống */
  autoH?: boolean;
  /** v57a khối chuyên ngành: số ngày hiện (Lịch tài nguyên), loại tài nguyên lọc, mã trường danh sách công đoạn, số mặt hàng hiện (Bán nhanh) */
  days?: 7 | 14; resKind?: string; ckKeys?: string[]; posItems?: number;
  /** v57b khung linh hoạt / khung tự do: các phần tử con; cách xếp (khung linh hoạt); khổ thiết kế + hít lưới (khung tự do) */
  elems?: LElem[]; flex?: LFlex; canvas?: { w: number; h: number; snap?: boolean };
};

/** v57b phần tử con trong Khung linh hoạt / Khung tự do. Chữ có thể gắn dữ liệu {{customer.name}}, {{order.code}}, {{order.total}}, {{cf.<mã>}} */
export type LElemKind = 'text' | 'badge' | 'button' | 'image' | 'divider';
export type LElem = {
  id: string; kind: LElemKind; text?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl'; weight?: 'normal' | 'medium' | 'bold'; tone?: string; align?: 'left' | 'center' | 'right'; mono?: boolean;
  /** khung linh hoạt: phần tử giãn chiếm chỗ trống */
  grow?: boolean;
  /** ảnh: https:// hoặc tệp kho riêng attach:… */
  url?: string;
  /** nút: hành động chung (quay lại, mở trang, liên kết, in) */
  act?: LBtnAct; arg?: string; btn?: 'primary' | 'ghost' | 'text';
  /** khung tự do: vị trí trên khổ thiết kế (px) và neo cạnh khi khung rộng / hẹp hơn khổ thiết kế */
  box?: { x: number; y: number; w: number; h: number };
  pin?: { h: 'left' | 'right' | 'center' | 'stretch'; v: 'top' | 'bottom' | 'center' | 'stretch' };
};
/** v57b cách xếp của Khung linh hoạt */
export type LFlex = { dir: 'row' | 'col'; gap: LTok; align: 'start' | 'center' | 'end' | 'stretch'; justify: 'start' | 'center' | 'end' | 'between'; wrap?: boolean };

/** v57a token khoảng cách (px) */
export type LTok = 0 | 4 | 8 | 12 | 16 | 24 | 32;

/** v57a khoảng cách & khung của khối: đệm trong, cách trên, cách dưới, khung (thẻ / viền / phẳng) */
export type LSpace = { pad?: LTok; mt?: LTok; mb?: LTok; frame?: 'card' | 'outline' | 'flat' };

/** v57a lưới của trang: chiều cao 1 hàng (8px mịn / 56px cổ điển), khoảng cách giữa khối, lề trang */
export type LGrid = { row: 8 | 56; gap: LTok; pad?: LTok };

export type LBlock = { id: string; type: LBlockType; pos: { lg: LPos; /** v57a độ rộng trên máy tính bảng (1–6 cột của lưới 6) */ md?: { w: number }; sm: { w: number; order: number } }; show: Record<LDevice, boolean>; config: LBlockCfg };

/** Một phiên bản bố cục của một trang (role = null: dùng chung mọi vai trò) */
export type LayoutVer = { id: string; schema: 1; page: LPage; version: number; status: 'DRAFT' | 'PUBLISHED'; role: Role | null; blocks: LBlock[]; /** v57a lưới trang (không có = cổ điển 56px, cách 12px) */ grid?: LGrid; note?: string; by: string; at: number; publishedAt?: number; publishedBy?: string; /** v56 bố cục riêng của một doanh nghiệp (nhân bản từ mẫu ngành): bản nháp / phát hành tách khỏi bản chung */ tenantId?: string; fromIndustry?: IndustryCode };

/** Áp dụng một phiên bản cho một cấp: toàn hệ thống / mô hình doanh nghiệp / riêng một doanh nghiệp */
export type LayoutAssign = { id: string; page: LPage; level: 'SYSTEM' | 'PROFILE' | 'TENANT'; profile: 'TRADING' | 'MFG' | null; tenantId: string | null; role: Role | null; verId: string; at: number; by: string };

export type LRow = { date: string; v: Record<string, number>; d: Record<string, string>; f: string[]; /** v54: phòng ban (lọc theo Bộ lọc chung) */ dp?: string };

// ---------------- v53: Trường tùy chỉnh ----------------
/**
 * Kiểu trường. v56 thêm kiểu chuyên ngành (giá trị lưu là chuỗi / số để dùng chung kho cf):
 *  - datetime_range: "YYYY-MM-DDTHH:mm/YYYY-MM-DDTHH:mm" (tự tính số giờ / ngày)
 *  - resource_picker: mã tài nguyên (xe, đội thợ, phòng chụp…), kiểm tra trùng lịch theo trường thời gian `rangeKey`
 *  - formula: số, tính từ các trường số theo `formula` (VD "dien_tich * don_gia")
 *  - checklist: JSON mảng các công đoạn đã xong (danh sách công đoạn trong `options`)
 *  - media_gallery: JSON mảng ảnh [{ name, url, path?, size }] (kho tệp riêng crm-attach)
 *  - signature: JSON { url, path?, sha256, at, by } (ảnh chữ ký + mã SHA-256)
 */
export type CfType = 'text' | 'number' | 'money' | 'date' | 'select' | 'user' | 'check'
  | 'datetime_range' | 'resource_picker' | 'formula' | 'checklist' | 'media_gallery' | 'signature';

/** Định nghĩa trường do 3A tạo. scope HEAD: đầu đơn; LINE: dòng hàng (chỉ ghi chú). key cố định sau khi tạo */
export type CfDef = {
  id: string; entity: CfEntity; scope: 'HEAD' | 'LINE'; key: string; label: string; type: CfType; options?: string[];
  required: 'NONE' | 'SAVE' | 'APPROVE';
  levels: { sys: boolean; tr: boolean; mfg: boolean; tenants: string[] };
  where: { form: boolean; info: boolean; list: boolean; filter: boolean };
  status: 'ACTIVE' | 'OFF'; order: number; at: number; by: string;
  /** v56 resource_picker: loại tài nguyên; trường datetime_range dùng để kiểm tra trùng lịch */
  resourceKind?: string; rangeKey?: string;
  /** v56 formula: biểu thức + - * / ( ) trên mã các trường số; đơn vị hiển thị */
  formula?: string; unit?: string;
  /** v56 trường sinh ra khi nhân bản mẫu ngành */
  fromIndustry?: IndustryCode;
};

/** v56 Mã ngành (mẫu ngành) */
export type IndustryCode = 'trade' | 'mfg_install' | 'studio' | 'car_rental' | 'booking' | 'canteen';

/** v56 Trường mẫu trong bộ mẫu ngành (chưa gắn doanh nghiệp) */
export type CfTemplate = Omit<CfDef, 'id' | 'levels' | 'status' | 'order' | 'at' | 'by' | 'fromIndustry'>;

/**
 * v56 Hồ sơ ngành (bộ mẫu ngành) lưu ở _platform/industryProfiles: từ điển thuật ngữ, trạng thái quy trình,
 * loại tài nguyên, trường mẫu, bố cục mẫu. "Áp dụng bộ mẫu ngành" sao chép trường + bố cục thành bản riêng của doanh nghiệp.
 */
export type IndustryProfile = {
  id: IndustryCode; label: string; desc: string;
  /** bộ mẫu đầy đủ (trade, mfg_install); ngành khác mới có hạ tầng: thuật ngữ, trạng thái, loại tài nguyên */
  ready: boolean;
  terms: Record<string, string>;
  workflowStates: { id: string; label: string; tone: Tone }[];
  resourceKinds: { id: string; label: string }[];
  cfTemplates: CfTemplate[];
  layoutTemplates: { page: LPage; blocks: LBlock[] }[];
  at?: number; by?: string;
};

/** v56 Tài nguyên của doanh nghiệp (xe, đội thợ, phòng chụp…): doanh nghiệp tự quản lý, lưu từng bản ghi */
export type Resource = { id: string; kind: string; name: string; code?: string; note?: string; active: boolean; at: number; by?: string };

export type CfVal = string | number | boolean;

/**
 * Tệp đính kèm đơn bán.
 * v55.1: tệp mới nằm ở kho riêng tư 'crm-attach' — `path` = đường dẫn trong kho, `url` = 'attach:<path>'.
 * Tệp cũ (trước v55.1) giữ nguyên: `url` là data: base64 hoặc link công khai của 'crm-files'; vẫn mở được.
 */
export type SaleFile = { id: string; name: string; url: string; size: number; type: string; at: number; by?: string; mimeType?: string; path?: string };
/** v55.1: tùy chọn cá nhân "Lưu cho tôi" — 1 bản ghi / người (id = mã nhân sự), đồng bộ theo doanh nghiệp */
export type UserPrefs = { id: string; prefs: Record<string, unknown>; at: number };

export type Department = { code: DeptCode; name: string; short: string; slaMinutes: number; headId?: string; receivesLeads: boolean; active: boolean };

export type User = {
  id: string; name: string; email: string; phone?: string; role: Role; dept?: DeptCode; active: boolean; approvalLimit: number;
  /** v27: chức danh hiển thị ở Danh bạ, ngày sinh (YYYY-MM-DD) cho mục Sinh nhật trên Bàn làm việc; tùy chọn */
  title?: string; birthday?: string;
  /** v34: ảnh đại diện (JPEG nhỏ), chữ ký email / báo giá */
  avatar?: string; signature?: string;
  /** Mật khẩu băm PBKDF2-SHA256 (base64) + salt; chưa có thì dùng mật khẩu khởi tạo và băm ở lần đăng nhập đầu */
  passwordHash?: string;
  salt?: string;
  mustChangePassword?: boolean;
  failedAttempts?: number;
  lockedUntil?: number;
  lastLoginAt?: number;
  /** Lần thao tác gần nhất (nhịp 1 phút) để hiện trạng thái online / vắng / ngoại tuyến */
  lastActiveAt?: number;
  passwordChangedAt?: number;
};

export type PriceProtection = { status: 'REQUESTED' | 'APPROVED' | 'REJECTED'; discountPct: number; reason: string; ref?: string; validUntil?: string };

export type BoqItem = { code: string; name: string; unit: string; qty: number; price: number; discountPct: number };

export type Attachment = { name: string; url: string; size: number };

export type Lead = {
  id: string;
  code: string;
  company: string;
  contact: string;
  phone: string;
  taxCode?: string;
  email?: string;
  segment: Segment;
  source: Source;
  region: Region;
  /** Tỉnh / thành phố */
  province?: string;
  /** Giá trị ước tính MKT nhập khi tạo lead; khi đã bóc tách thì lấy tổng các dòng BOQ */
  boqValue: number;
  boqNote: string;
  hasBoqFile: boolean;
  boqFile?: { name: string; url: string };
  attachments?: Attachment[];
  boqStatus?: BoqStatus;
  boqItems?: BoqItem[];
  priceProtection?: PriceProtection;
  getflySync?: { status: 'QUEUED' | 'PENDING' | 'SYNCED' | 'FAILED'; orderCode?: string; accountCode?: string; error?: string; at?: number; quoteId?: string; payload?: GetflyOrderPayload };
  /** Phiên bản báo giá khách chấp nhận khi chốt đơn — nguồn duy nhất cho đơn Getfly */
  wonQuoteId?: string;
  /** Ngày chốt đơn và doanh số ghi nhận (trước VAT) */
  wonAt?: string;
  wonAmount?: number;
  receivedDaysAgo: number;
  status: LeadStatus;
  lostReason?: LostReason;
  lostNote?: string;
  routedAt?: number;
  quoteDeadline?: number;
  quoteEscalated?: boolean;
  slaAlerted?: boolean;
  score?: number;
  dept?: DeptCode;
  assignee?: string;
  routingReason?: string;
  slaDeadline?: number;
  slaMet?: boolean;
  customerId?: string;
  /** Đơn hàng công trình tạo từ lead (mô hình sản xuất) */
  jobId?: string;
  /** v55.3: trường tùy chỉnh do 3A định nghĩa (entity 'lead') */
  cf?: Record<string, CfVal>;
};

export type Customer = {
  id: string;
  code: string;
  name: string;
  taxCode: string;
  segment: Segment;
  tier: Tier;
  region: Region;
  dept: DeptCode;
  amId?: string;
  /** Nguồn khách hàng — danh mục động, có cờ isMarketing để tính ROI Marketing */
  sourceId: string;
  status: CustomerStatus;
  /** Ngày trở thành khách hàng (ISO) */
  createdAt: string;
  contactName: string;
  contactTitle: string;
  contactPhone: string;
  contactEmail: string;
  /** v51: email nhận hóa đơn điện tử (trống thì dùng email liên hệ) */
  invoiceEmail?: string;
  address: string;
  creditLimit: number;
  debt: number;
  ytdRevenue: number;
  lastYearRevenue: number;
  getflyAccountId?: number;
  getflyAccountCode?: string;
  baseline?: { revenue: number; debt: number };
  /** v55.3: trường tùy chỉnh do 3A định nghĩa (entity 'customer') */
  cf?: Record<string, CfVal>;
  /** v60: kết quả tra cứu mã số thuế lần gần nhất (tên, địa chỉ đăng ký thuế, tình trạng, nguồn, thời điểm) */
  taxInfo?: TaxInfo;
  /** v61: điện thoại, email chung của khách (trống thì dùng của người liên hệ chính) */
  phone?: string; email?: string;
  /** v61: danh sách người liên hệ; người liên hệ chính đồng bộ sang contactName / contactTitle / contactPhone / contactEmail */
  contacts?: CustomerContact[];
};

/** v61 Người liên hệ của khách hàng */
export type CustomerContact = { id: string; salutation?: string; name: string; title?: string; phone?: string; email?: string; birthday?: string; gender?: 'M' | 'F' | ''; note?: string; /** nhận email (thông báo, hóa đơn) */ mail?: boolean; primary?: boolean };

/** v61 Nguồn đơn hàng (Cài đặt › Bán hàng); ngừng dùng thì ẩn khỏi form, đơn cũ giữ nguyên tên nguồn */
export type SaleOrigin = { id: string; name: string; active: boolean };

/** v60: dữ liệu đăng ký thuế tra được qua máy chủ (nguồn đổi được theo doanh nghiệp). status chỉ có khi nguồn trả về */
export type TaxInfo = { taxCode: string; name: string; shortName?: string; intlName?: string; address?: string; status?: string; source: string; at: number };

/** Dòng báo giá: giá niêm yết theo bảng giá, chiết khấu dòng, đơn giá chốt = niêm yết x (1 - CK) */
export type QuoteLine = { sku: string; name: string; unit: string; qty: number; listPrice: number; discountPct: number; note?: string; vat?: number };

/**
 * v65: nháp báo giá do Trợ lý AI tạo theo yêu cầu của nhân viên. CHƯA phải báo giá: chưa có số BG, chưa duyệt giá, chưa
 * gửi khách. Nhân viên mở trong Soạn báo giá (giá theo bảng giá của khách) rồi bấm Tạo báo giá như thường => luồng duyệt
 * giá / GM% của báo giá giữ nguyên. Bỏ nháp chỉ đổi trạng thái, không xóa.
 */
export type AiQuoteDraftStatus = 'OPEN' | 'USED' | 'DISMISSED';
export type AiQuoteDraft = {
  id: string; customerId: string; customerName: string; leadId?: string; tier: PriceTier; lines: QuoteLine[];
  /** Cộng tiền hàng trước VAT theo bảng giá lúc tạo nháp */
  amount: number; vatPct?: number; note?: string; createdBy?: string; createdAt: number; status: AiQuoteDraftStatus;
  quoteId?: string; quoteCode?: string; usedAt?: number; usedBy?: string; source: 'AI';
};

/** Payload tạo đơn Getfly API v3 (giống server action syncWonProjectToGetfly) */
export type GetflyOrderPayload = {
  order_info: { account_code: string; account_name: string; account_phone?: string; order_date: string; discount: number; discount_amount: number; vat: number; vat_amount: number; amount: number; source_name: string };
  products: { product_code: string; product_name: string; quantity: number; price: number; product_sale_off: number; cash_discount: number }[];
  terms: string[];
};

export type Quote = {
  id: string;
  code: string;
  leadId: string;
  version: number;
  date: string; // ISO
  /** Cộng tiền hàng trước VAT — luôn tính từ lines, không nhập tay */
  amount: number;
  lines: QuoteLine[];
  vatPct: number;
  tier?: PriceTier;
  /** Mẫu báo giá dùng khi tạo / xuất */
  templateId?: string;
  /** Báo giá cho khách không gắn dự án */
  customerId?: string;
  /** Toàn bộ nội dung đã soạn (pháp nhân, điều khoản) để mở lại / xuất lại đúng bản đã lưu */
  quoteForm?: ComposerForm;
  exports?: { format: 'PDF' | 'WORD'; at: string; by?: string }[];
  /** Biên lợi nhuận gộp và thẩm quyền duyệt theo GM% */
  gmPct?: number;
  approvalLevel?: ApprovalLevel;
  /** Yêu cầu duyệt giá (khi GM thấp / đơn lớn); xuất PDF chỉ khi đã duyệt */
  approval?: QuoteApproval;
  createdBy?: string;
  createdAt?: number;
  discountPct: number;
  validUntil: string;
  status: QuoteStatus;
  note: string;
  file?: { name: string; url: string };
  /** v44: báo giá nháp cho khách lẻ chưa có trong CRM (không pháp nhân, không công nợ): không cần duyệt giá */
  draft?: boolean;
  /** v45: báo giá gốc của chuỗi điều chỉnh (khi không gắn dự án) */
  rootId?: string;
};

export type GetflyOrderRec = {
  orderId: number;
  orderCode: string;
  customerId: string;
  orderDate: string;
  gross: number;
  vat: number;
  net: number;
  paid: number;
  approved: boolean;
  source: 'MDF_APP' | 'GETFLY';
  leadCode?: string;
  lines: number;
  products?: { code: string; name: string; qty: number; price: number }[];
};

export type GetflyConfig = {
  baseUrl: string;
  apiKey: string;
  webhookSecret: string;
  taxCodeField: string;
  defaultVatPct: number;
  isActive: boolean;
  /** Mô phỏng: không gọi Getfly thật, dùng để thử luồng */
  demoMode?: boolean;
  lastTest?: { at: number; ok: boolean; message: string };
  lastFullSyncAt?: number;
};

export type GetflyLog = { id: string; at: number; direction: 'OUT' | 'IN'; title: string; ok: boolean; detail: string };

/**
 * Ngân sách Hãng theo từng năm tài chính (lưu lịch sử nhiều năm).
 * spent / committed hiển thị được tính lại từ chương trình & claim của năm đó (+ openingSpent nhập tay cho năm cũ).
 */
export type Budget = {
  /** Phân bổ theo hạng mục của năm này; thiếu thì lấy số mặc định của hạng mục */
  allocations?: Record<string, number>;
  /** Số đã tiêu ghi nhận ngoài hệ thống (năm trước khi dùng app) */
  openingSpent?: number;
  note?: string;
  /** false = năm chưa khai báo ngân sách (bản ghi tạm để giao diện không lỗi) */
  declared?: boolean;
  vendor: string;
  vendorCode: string;
  fiscalYear: number;
  mdfTotal: number;
  csTotal: number;
  total: number;
  spent: number;
  committed: number;
  periodStart: string;
  periodEnd: string;
};

export type ClaimRules = { minPhotos: number; requireWatermark: boolean; gpsBlocking: boolean };

export type Policy = { claimWindowDays: number; rules: ClaimRules };

/** Nhóm khách hàng (phân loại đại lý / nhà thầu) */
export type SegmentDef = { code: string; name: string; deptNorth: DeptCode; deptSouth: DeptCode; mdfEligible: boolean; points: number; system?: boolean };

export type SegmentRules = Record<Segment, SegmentDef>;

export type TierRule = { tier: Tier; name: string; minRevenue: number; mdfCap: number; tone: Tone };

/** Hạng mục ngân sách Hãng: số tiền phân bổ + chứng từ bắt buộc khi claim */
export type BudgetCategory = { code: string; name: string; fund: FundCode; amount: number; color: string; required: PopType[]; settlement: Settlement };

export type PopDocDef = { code: string; name: string; system?: boolean };

export type CustomerSource = { id: string; name: string; isMarketing: boolean };

/** Ngân sách Marketing nội bộ VASSH — tách riêng, không thuộc quỹ Hãng */
/** v72: mỗi dòng ngân sách MKT là một đề xuất hoạt động của doanh nghiệp; dòng cũ chưa có status coi như đã duyệt */
export type MktItemStatus = 'PROPOSED' | 'APPROVED' | 'REJECTED';
export type MktItem = { id: string; name: string; source: Source | ''; planned: number; spent: number; status?: MktItemStatus; month?: string; note?: string; proposedBy?: string; decidedBy?: string; decidedAt?: string };

// ---------------- Lịch công tác / hoạt động nhân sự ----------------
export type ActivityType = 'MEETING' | 'SURVEY' | 'TRIP' | 'LEAVE' | 'TRAINING' | 'EVENT' | 'OTHER';

export type ActivityStatus = 'PLANNED' | 'PENDING_APPROVAL' | 'NEED_INFO' | 'APPROVED' | 'REJECTED' | 'DONE' | 'CANCELLED';

/** Nghỉ / giải trình chấm công */
export type LeaveKind = 'LEAVE' | 'LATE' | 'EARLY' | 'NO_CHECKIN';

export type ExpenseStatus = 'SUBMITTED' | 'HEAD_APPROVED' | 'PAID' | 'REJECTED';

export type ActivityExpense = { id: string; name: string; amount: number; fileName: string; url: string };

export type ActivityCheckin = { at: string; lat: number; lng: number; accuracy?: number; simulated?: boolean; lateMinutes: number; photos: { name: string; url: string }[] };

export type Activity = {
  id: string;
  userId: string;
  type: ActivityType;
  title: string;
  from: string; // yyyy-mm-ddThh:mm
  to: string;
  location: string;
  customerId?: string;
  leadId?: string;
  programId?: string;
  /** Chi phí dự kiến */
  cost: number;
  /** Mục tiêu / ghi chú (với nghỉ: lý do cá nhân) */
  note: string;
  result?: string;
  nextAction?: string;
  status: ActivityStatus;
  approvedBy?: string;
  rejectNote?: string;
  /** Nội dung Trưởng phòng yêu cầu bổ sung */
  requestNote?: string;
  // Công tác ngoại tỉnh
  transport?: string;
  lodging?: string;
  advance?: number;
  // Nghỉ / giải trình
  leaveKind?: LeaveKind;
  checkin?: ActivityCheckin;
  expenses?: ActivityExpense[];
  expenseStatus?: ExpenseStatus;
  expenseNote?: string;
  /** Thời điểm gửi duyệt (tính SLA) */
  submittedAt?: number;
  expenseSubmittedAt?: number;
  createdAt: string;
  createdBy?: string;
};

/** Gói phân hệ theo mô hình kinh doanh: thương mại – phân phối, sản xuất – lắp đặt, hoặc dùng tất cả */
export type BusinessProfile = 'TRADING' | 'MANUFACTURING' | 'ALL' | 'CUSTOM';

export type CompanyBranch = { name: string; address: string; print: boolean };

/** v44: branches = văn phòng / chi nhánh; mục print in lên báo giá qua {{company_branches}} */
export type CompanyInfo = { branches?: CompanyBranch[]; appName: string; legalName: string; shortName: string; taxCode: string; address: string; phone: string; email: string; website: string; logo?: string; representative: string; representativeTitle: string; bankAccount: string; bankName: string; stamp?: string; profile?: BusinessProfile; enabledModules?: Partial<Record<Module, boolean>> };

// ---------------- Trung tâm phê duyệt ----------------
export type ApprovalKind = 'QUOTE' | 'CONTRACT' | 'ACTIVITY' | 'EXPENSE' | 'PROGRAM' | 'CLAIM' | 'LEAD_ASSIGN' | 'STOCK' | 'RECEIPT' | 'CASH' | 'CONTENT' | 'VOUCHER' | 'SALE' | 'SALE_PAY' | 'JOB_QUOTE' | 'DESIGN' | 'REQUEST' | 'PURCHASE';

export type ApprovalDecision = 'APPROVED' | 'REJECTED' | 'NEED_INFO';

// ---------------- v48: QUY TRÌNH & PHÊ DUYỆT (kiểu dữ liệu) ----------------
export type WfOp = 'lt' | 'gt' | 'eq' | 'ne' | 'empty';

export type WfCond = { field: string; op: WfOp; value?: number | string };

/** Người duyệt của một bước: trưởng phòng của khách / dự án / người gửi, quản lý trực tiếp, vai trò, người cụ thể, thủ kho */
export type WfWhoKind = 'DEPT_HEAD' | 'MANAGER' | 'ROLE' | 'USER' | 'WH_MANAGER';

export type WfWho = { kind: WfWhoKind; role?: Role; userId?: string };

export type WfStep = {
  id: string; name: string; who: WfWho;
  /** Chỉ chạy khi khớp một trong các điều kiện (trống = luôn chạy) */
  when?: WfCond[];
  /** Cần 1 người trong nhóm hay tất cả */
  mode?: 'ANY' | 'ALL';
  slaMin: number;
  /** Hạn mức của bước: vượt thì tự thêm bước Giám đốc */
  limit?: number;
  /** Người duyệt phải có hạn mức duyệt cá nhân (Phòng ban & nhân sự) không nhỏ hơn giá trị */
  userLimit?: boolean;
  /** Quyền phải có (theo vai trò) để duyệt bước; người cụ thể thì không xét */
  perm?: Action;
  overdue?: 'REMIND' | 'ESCALATE';
  allowNeedInfo?: boolean;
};

export type WfFieldType = 'TEXT' | 'LONG' | 'NUMBER' | 'MONEY' | 'DATE' | 'SELECT' | 'MULTI' | 'FILE' | 'USER' | 'LINK';

export type WfField = { id: string; label: string; type: WfFieldType; required?: boolean; options?: string[] };

export type WfAfter = 'NOTIFY' | 'CASH_OUT' | 'NOTIFY_USER';

export type WfDef = {
  key: string; name: string; group: string; desc?: string;
  /** Quy trình có sẵn của hệ thống (không xóa được); lockSteps: số bước cố định theo nghiệp vụ; lockEnable: luôn bật */
  builtin?: boolean; lockSteps?: boolean; lockEnable?: boolean; mode?: 'TRADING' | 'MFG';
  /** v66: người duyệt cố định theo nghiệp vụ (máy chủ cũng kiểm tra), chỉ sửa được SLA */
  lockWho?: boolean;
  enabled: boolean; version: number;
  /** Cần duyệt khi khớp một trong các điều kiện (trống = mọi yêu cầu); triggerText: điều kiện cố định của quy trình có sẵn */
  trigger: WfCond[]; triggerText?: string; skipText?: string;
  steps: WfStep[];
  /** Đề nghị tự tạo: biểu mẫu, tiền tố mã, ai được gửi, việc làm sau khi duyệt */
  form?: WfField[]; prefix?: string; submitRoles?: Role[]; after?: WfAfter[]; notifyUserId?: string;
  updatedAt?: number; updatedBy?: string;
  history?: { version: number; at: number; by?: string; note: string; steps: WfStep[]; trigger: WfCond[] }[];
};

export type WfPolicy = {
  /** Không ai tự duyệt yêu cầu của mình */ noSelf: boolean;
  /** Doanh nghiệp chỉ có 1 Giám đốc: Giám đốc tự duyệt, ghi nhật ký */ soleBodSelf: boolean;
  /** Giám đốc duyệt thay được mọi bước */ bodOverride: boolean;
  /** Quá SLA thì chuyển thêm cho cấp trên (trưởng phòng của người duyệt hoặc Giám đốc) */ escalate: boolean;
  /** Người duyệt nghỉ phép cả ngày (đã duyệt): tự chuyển cho người thay */ leaveDelegate: boolean;
};

export type WfDelegation = { id: string; fromId: string; toId: string; from: string; to: string; note?: string; by?: string; at: number };

export type WfDecision = { step: number; by: string; decision: ApprovalDecision; note?: string; at: number; onBehalf?: string; self?: boolean };

export type WfRunStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'NEED_INFO' | 'CANCELLED';

/** Tiến trình duyệt: với quy trình có sẵn lưu các bước đã duyệt (giữ phiên bản lúc bắt đầu); với đề nghị tự tạo là chính bản ghi đề nghị */
export type WfRun = {
  id: string; key: string; refId: string; version: number; steps: WfStep[]; decisions: WfDecision[]; status: WfRunStatus; startedAt: number;
  code?: string; title?: string; requesterId?: string; dept?: string; amount?: number; form?: Record<string, string>; files?: Record<string, { name: string; url: string }[]>;
  doneAt?: number; cashId?: string;
};

export type WfSubject = { requesterId?: string; dept?: string; amount?: number; whId?: string; vals: Record<string, number | string | null | undefined> };

export type WfCtx = { users: User[]; departments: Department[]; warehouses: WarehouseInfo[]; activities: Activity[]; delegations: WfDelegation[]; policy: WfPolicy; perms: Perms; me?: User; now: number;
  /** v64: cách đọc ngày / giờ địa phương. App (trình duyệt) bỏ trống = giờ của máy như trước; máy chủ (Trợ lý AI) truyền giờ Việt Nam */
  clock?: WfClock };

/** v64: đổi mốc thời gian sang ngày địa phương (YYYY-MM-DD) và đọc chuỗi ngày giờ không múi giờ ('YYYY-MM-DDTHH:mm') */
export type WfClock = { day: (t: number) => string; parse: (s: string) => number };

/** Duyệt giá báo giá theo GM% / giá trị đơn */
export type QuoteApproval = { status: 'PENDING' | ApprovalDecision; level: 'HEAD' | 'BOD'; reasons: string[]; requestedAt: number; requestedBy?: string; decidedBy?: string; decidedAt?: number; note?: string };

/** Nhật ký quyết định (lịch sử đã xử lý) */
export type ApprovalLog = { id: string; kind: ApprovalKind; refId: string; title: string; requesterId?: string; deciderId: string; decision: ApprovalDecision; note?: string; at: number; amount?: number };

/** Nhật ký bảo mật & thao tác nhạy cảm */
export type AuditLevel = 'INFO' | 'WARN' | 'SECURITY';

export type AuditLog = { id: string; at: number; userId?: string; action: string; detail: string; level: AuditLevel };

export type SecurityPolicy = { minPasswordLength: number; lockoutAttempts: number; lockoutMinutes: number; idleMinutes: number; sessionDays: number; roleSwitch: boolean; forceChangeDefault: boolean };

// ---------------- Sản xuất (xưởng nội thất / nhôm kính) ----------------
/** Lệnh sản xuất rút gọn 3 trạng thái */
export type WoStage = 'WAITING' | 'IN_PROGRESS' | 'DONE';

export type WoItem = { id: string; name: string; spec: string; unit: string; qty: number; done: number };

export type WoMaterial = { id: string; name: string; unit: string; required: number; issued: number };

export type QcCheck = { key: string; label: string; passed?: boolean; note?: string };

export type WorkOrder = {
  id: string; code: string; title: string; leadId?: string; customerId?: string; contractId?: string; jobId?: string;
  stage: WoStage; priority: 'NORMAL' | 'URGENT'; startDate: string; dueDate: string; leaderId?: string;
  items: WoItem[]; materials: WoMaterial[]; qc: QcCheck[]; note: string;
  history: { stage: WoStage; at: number; by?: string; note?: string }[];
  createdAt: string; createdBy?: string; startedAt?: number; doneAt?: number;
  /** v26: bước thiết kế / bản vẽ triển khai trước khi cắt; tùy chọn, dữ liệu cũ không có vẫn hợp lệ */
  design?: { status: DesignStatus; by?: string; at?: number; note?: string };
};

export type DesignStatus = 'DRAFTING' | 'REVIEW' | 'APPROVED';

// ---------------- Đơn hàng công trình (mô hình xưởng sản xuất – lắp đặt) ----------------
/** Đơn vị tính bảng đơn giá: m² (rộng × cao), mét dài, bộ, cái */
export type PriceUnit = 'M2' | 'MD' | 'SET' | 'PCS';

export type PriceItem = { id: string; code: string; name: string; category: string; unit: PriceUnit; price: number; cost: number; minMeasure?: number; note?: string; active: boolean };

/** Dòng khảo sát / báo giá: kích thước mm, chiều dài m */
export type JobLine = { id: string; priceItemId?: string; name: string; location: string; unit: PriceUnit; width: number; height: number; length: number; qty: number; unitPrice: number; unitCost: number; discountPct: number; note?: string };

export type JobQuote = { id: string; version: number; at: string; by?: string; lines: JobLine[]; subtotal: number; vatPct: number; total: number; cost: number; note?: string;
  /** v48: duyệt báo giá lãi gộp thấp (theo quy trình) */
  approval?: { status: 'PENDING' | ApprovalDecision; reasons: string[]; requestedAt: number; requestedBy?: string; decidedBy?: string; decidedAt?: number; note?: string; gm?: number } };

/** Đợt thanh toán: mốc kích hoạt khi chốt (cọc), khi giao / lắp đặt, khi nghiệm thu */
export type PayTrigger = 'SIGN' | 'DELIVERY' | 'ACCEPT';

export type PayStage = { id: string; label: string; pct: number; trigger: PayTrigger };

export type JobLostReason = 'PRICE' | 'COMPETITOR' | 'POSTPONED' | 'NO_RESPONSE' | 'OTHER';

export type JobFile = { id: string; name: string; url: string; kind: 'DRAWING' | 'PHOTO'; at: string; by?: string };

export type Job = {
  id: string; code: string; title: string; customerId: string; leadId?: string; ownerId?: string; dept?: DeptCode;
  siteAddress: string; siteContact?: string; sitePhone?: string;
  /** Bản nháp đang khảo sát; mỗi lần "Lưu báo giá" chụp thành 1 phiên bản */
  draft: JobLine[]; vatPct: number; quotes: JobQuote[]; files: JobFile[];
  surveyCheckins: { at: string; lat: number; lng: number; simulated?: boolean; by?: string }[];
  schedule: PayStage[];
  wonAt?: string; wonVersion?: number; contractValue?: number;
  lostAt?: string; lostReason?: JobLostReason; lostNote?: string;
  warrantyMonths: number; note: string; createdAt: string; createdBy?: string;
  /** Thời gian hẹn khảo sát (yyyy-MM-ddTHH:mm) */
  appointmentAt?: string;
  /** Nhật ký chăm sóc khi báo giá chưa chốt hoặc đã trượt */
  care?: JobCare[];
  commission?: JobCommission;
};

export type JobCare = { id: string; at: number; by?: string; note: string; nextAt?: string };

/** Phiếu thu: tiền mặt đang giữ -> đã nộp -> kế toán xác nhận (mới ghi nhận doanh số) */
export type ReceiptStatus = 'HOLDING' | 'SUBMITTED' | 'CONFIRMED' | 'REJECTED';

export type Receipt = {
  id: string; code: string; jobId: string; stageId?: string; amount: number; method: 'CASH' | 'TRANSFER';
  collectedBy: string; collectedAt: number; photo?: string; note?: string;
  status: ReceiptStatus; submittedAt?: number; confirmedBy?: string; confirmedAt?: number; rejectNote?: string;
};

export type MfgConfig = { schedule: PayStage[]; vatPct: number; quoteValidDays: number; warrantyMonths: number; submitHours: number; productionDays: number; openingCash: number; openingBank: number; creditDays: number; dueDays: number; salesCommissionPct: number; installCommissionPct: number; agingScheme?: AgingScheme;
  /** v51.3: chế độ kế toán (bộ tài khoản, quy tắc định khoản) của doanh nghiệp */
  acct?: AcctConfig;
  /** v61: danh mục nguồn đơn hàng (chưa khai báo thì dùng danh mục mặc định SALE_ORIGINS_DEF) */
  saleOrigins?: SaleOrigin[];
  /** v61: giá trị điền sẵn khi lên đơn bán (Cài đặt › Bán hàng); số ngày công nợ lấy từ creditDays */
  saleDefaults?: SaleDefaults };

/** v61 Mặc định khi lên đơn bán: người lên đơn vẫn đổi được trên từng đơn */
export type SaleDefaults = {
  /** id nguồn đơn trong saleOrigins (ngừng dùng / đã xóa thì lấy nguồn đang dùng đầu tiên) */
  origin?: string;
  /** kho xuất (kho tạm ngưng / đã xóa thì lấy kho tổng) */
  whId?: string;
  delivery?: SaleDelivery;
  pay?: 'CASH' | 'BANK' | 'CREDIT';
  /** tích sẵn "Xuất hóa đơn thuế" cho mọi đơn mới */
  invoice?: boolean;
  /** tự tích "Xuất hóa đơn thuế" khi chọn khách có mã số thuế (mặc định bật) */
  invoiceTax?: boolean;
};

/** Chế độ kế toán: TT 99/2025/TT-BTC (thay TT 200) hoặc TT 133/2016/TT-BTC (DN nhỏ và vừa) */
export type AcctStd = 'TT99' | 'TT133';

export type Acct = { code: string; name: string; parent?: string; custom?: boolean };

/** Sự kiện kinh tế → cặp Nợ / Có. Ký hiệu: @FUND quỹ của phiếu, @FUND_TO quỹ nhận (chuyển quỹ), @CAT tài khoản theo khoản mục */
export type AcctEvent = 'IN_SALE' | 'IN_OTHER' | 'IN_ADV_BACK' | 'OUT_COST' | 'OUT_VENDOR' | 'OUT_ADVANCE' | 'OUT_REFUND' | 'TRANSFER' | 'SALE_REVENUE' | 'SALE_COGS' | 'SALE_RETURN' | 'SALE_RETURN_STOCK';

export type PostRule = { dr: string; cr: string };

export type AcctConfig = { std: AcctStd; year: number; chosenAt: number; chosenBy?: string; custom: Acct[]; rules: Record<AcctEvent, PostRule>; cats: Record<string, string>; funds: Record<CashAccount, string>; vatIn: string; vatOut: string;
  /** v58: thời điểm ghi doanh thu (mặc định khi giao hàng); ngày bắt đầu ghi sổ; khóa kỳ đến hết ngày; số dư đầu kỳ */
  revenueAt?: RevenueAt; journalSince?: string; lockedUntil?: string; opening?: AcctOpening };

/** Một dòng định khoản (bút toán đơn) */
export type JLine = { id: string; date: string; ref: string; desc: string; dr: string; cr: string; amount: number; saleId?: string; src: 'CASH' | 'SALE' };

/** Cách phân nhóm tuổi nợ: theo tuổi chứng từ (<30 / 31–60 / >60 ngày) hoặc theo số ngày quá hạn (1–15 / 16–30 / >30) */
export type AgingScheme = 'AGE_30_60' | 'OVERDUE_15_30';

// ---------------- Kho vật tư: nhập xuất tồn ----------------
export type StockItem = { id: string; code: string; name: string; category: string; unit: string; minStock: number; cost: number; active: boolean; note?: string };

/**
 * v65: báo cáo hao hụt / lỗi vật tư tại công trình (Trợ lý AI ghi, hoặc nhập trên app). KHÔNG tự trừ tồn:
 * kho kiểm tra rồi xác nhận / bác bỏ (người báo không tự xác nhận), điều chỉnh tồn bằng phiếu kiểm kê như thường.
 */
export type MaterialIssueStatus = 'OPEN' | 'CONFIRMED' | 'REJECTED';
export type MaterialIssue = {
  id: string; code: string; itemId: string; itemCode: string; itemName: string; unit: string;
  /** Số lượng hao hụt theo đơn vị của vật tư; giá trị ước tính = qty × giá bình quân lúc báo */
  qty: number; unitCost: number; value: number; description: string;
  jobId?: string; jobCode?: string; woId?: string; by?: string; at: number; status: MaterialIssueStatus;
  decidedBy?: string; decidedAt?: number; decisionNote?: string; source?: 'AI' | 'APP';
};

/** IN nhập kho, OUT xuất kho (cho lệnh sản xuất / đơn hàng), ADJUST kiểm kê (+/-) */
export type InvMoveType = 'IN' | 'OUT' | 'ADJUST';

export type InvMove = { id: string; code: string; type: InvMoveType; date: string; itemId: string; qty: number; unitCost: number; partner?: string; jobId?: string; woId?: string; note?: string; by?: string; at: number };

// ---------------- Thu chi ----------------
export type CashAccount = 'CASH' | 'BANK';

/** Phiếu thu / chi / chuyển quỹ (tiền thu khách đã xác nhận lấy tự động từ phiếu thu đơn hàng) */
export type CashSource = 'MANUAL' | 'RECEIPT' | 'EXPENSE' | 'ADVANCE' | 'STOCK' | 'MDF_SURPLUS' | 'COMMISSION' | 'SALE' | 'REQUEST';

export type CashEntry = {
  id: string; code: string; kind: 'IN' | 'OUT' | 'TRANSFER'; date: string; account: CashAccount; toAccount?: CashAccount; category: string; amount: number;
  partner?: string; jobId?: string; ref?: string; note?: string; by?: string; at: number;
  /** Phiếu tự sinh: nguồn nghiệp vụ và mã bản ghi gốc (chống sinh trùng) */
  source?: CashSource; sourceId?: string; claimId?: string;
  /** v51.2: phiếu đảo của phiếu nào; các khoản thu / hoàn tiền trên đơn mà phiếu này gộp; đơn bán chịu chi phí; hóa đơn đầu vào; chứng từ kèm; loại thu / chi */
  reverses?: string; payIds?: string[]; saleId?: string; invNo?: string; vatRate?: number; files?: CashFile[]; sub?: CashSub;
  /** v51.3: một phiếu chi phân bổ cho nhiều đơn (số tiền gồm thuế của từng đơn) và cách phân bổ */
  allocs?: { saleId: string; amount: number }[]; allocBy?: CostAllocBy;
};

export type CostAllocBy = 'REVENUE' | 'QTY' | 'EQUAL';

export type CashFile = { name: string; url: string };

/** Loại phiếu: thu tiền khách / thu khác; chi phí / trả NCC / tạm ứng / hoàn tiền khách */
export type CashSub = 'CUSTOMER' | 'OTHER' | 'ADV_BACK' | 'COST' | 'VENDOR' | 'ADVANCE' | 'REFUND';

/** Hoa hồng đã quyết toán của 1 đơn (chỉ khi kế toán đã xác nhận thu đủ 100%) */
export type JobCommission = { paidAt: number; by: string; base: number; lines: { userId: string; role: 'SALES' | 'INSTALL'; amount: number }[] };

/** Doanh nghiệp dùng chung hệ thống, dữ liệu tách riêng */
export type Org = { id: string; name: string; shortName: string; domain: string; profile: BusinessProfile; color: string;
  /** v39: logo (data URL), quản trị viên đầu tiên, doanh nghiệp do 3A Platform tạo thêm */
  logo?: string; adminEmail?: string; adminName?: string; custom?: boolean };

// ---------------- Lắp đặt & nghiệm thu ----------------
export type InstallStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'ACCEPTED';

export type InstallDefect = { id: string; text: string; fixed: boolean; at: number };

/** Biên bản nghiệm thu, bàn giao, thanh toán & bảo hành, ký điện tử 2 bên */
export type InstallAcceptance = {
  at: string; customerRep: string; customerTitle: string; customerPhone?: string; result: 'PASS' | 'PASS_WITH_NOTES'; note: string; by?: string;
  docCode?: string; checked?: string[]; customerSign?: string; staffSign?: string; signedAt?: number; hash?: string;
  paidAmount?: number; paidMethod?: 'CASH' | 'TRANSFER'; receiptId?: string; debtAfter?: number; warrantyMonths?: number; warrantyUntil?: string;
};

export type InstallJob = {
  id: string; code: string; title: string; workOrderId?: string; leadId?: string; customerId?: string; jobId?: string;
  address: string; leaderId?: string; team: string[]; from: string; to: string; status: InstallStatus;
  checkins: { at: string; lat: number; lng: number; simulated?: boolean; photos: { name: string; url: string }[] }[];
  defects: InstallDefect[];
  acceptance?: InstallAcceptance;
  note: string; createdAt: string;
};

/** v72 Hãng tài trợ quỹ (MDF / CS): mỗi hãng = một `vendorCode` trong ngân sách đã khai. Doanh nghiệp có 0, 1 hoặc nhiều hãng */
export type Sponsor = { code: string; name: string };

export type Program = {
  /** v72: mã hãng tài trợ (Budget.vendorCode). Chương trình cũ không có = hãng khai báo đầu tiên */
  sponsor?: string;
  id: string;
  /** Mã đề xuất nội bộ, hệ thống tự sinh khi lập */
  code: string;
  /** Mã Pre-Approval do 3M cấp — nhập khi ghi nhận Hãng duyệt */
  preApprovalId?: string;
  title: string;
  type: ProgramType;
  customerId?: string;
  dept: DeptCode;
  requested: number;
  sharePct: number;
  held: number;
  start: string;
  end: string;
  expectedLeads?: number;
  status: ProgramStatus;
  requestedBy?: string;
  requestedAt?: number;
  approvedBy?: string;
  vendorApprovedAt?: string;
  claimId?: string;
};

export type Proof = {
  id: string;
  type: PopType;
  name: string;
  verification: Verification;
  watermark?: boolean;
  inWindow?: boolean;
  gps?: string;
  capturedAt?: string;
  attendeeCount?: number;
  duplicateOf?: string;
  hue?: number;
  url?: string;
  size?: number;
  checksum?: string;
  uploaded?: boolean;
};

export type Claim = {
  id: string;
  code: string;
  preApprovalId: string;
  preApprovalApproved: boolean;
  programId?: string;
  programTitle: string;
  programType: ProgramType;
  customerId?: string;
  dept: DeptCode;
  period: string;
  expectedAttendees?: number;
  claimed: number;
  cap: number;
  invoice: { serial: string; number: string; date: string; supplierTax: string; amount: number } | null;
  daysLeft: number;
  submitted: boolean;
  vatCheck?: 'MATCHED' | 'MISMATCH';
  vatNote?: string;
  vendorApproved?: number;
  creditNote?: { number: string; date: string; amount: number };
  offset?: boolean;
  /** Chi phí thực tế triển khai — tổng costLines nếu có, không thì dùng actualCost */
  actualCost?: number;
  costLines?: CostLine[];
  /** Phân bổ thặng dư (chỉ với hạng mục khoán theo hoạt động) */
  surplusAllocation?: SurplusAllocation;
  /** Credit Note cấn trừ vào PO nhập khẩu nào */
  offsetPoId?: string;
  /** Phiếu thu nội bộ đã hạch toán thặng dư quỹ */
  surplusEntryId?: string;
  proofs: Proof[];
};

export type Check = { key: string; label: string; severity: 'BLOCKER' | 'WARNING'; passed: boolean; detail: string };

export type Perms = { modules: Record<Role, Record<Module, boolean>>; actions: Record<Action, Role[]>; /** v34: phạm vi dữ liệu theo vai trò, ngoại lệ từng tài khoản */ scope?: Partial<Record<Role, DataScope>>; users?: Record<string, UserPerm> };

export type Catalog = { segments: SegmentDef[]; tiers: TierRule[]; categories: BudgetCategory[]; popDocs: PopDocDef[]; sources: CustomerSource[] };

export type SaleStage = 'APPROVAL' | 'REJECTED' | 'READY' | 'WAIT_WH' | 'PARTIAL' | 'SHIPPING' | 'DONE' | 'CANCELLED';

export type SaleStockData = { skus: SkuItem[]; warehouses: WarehouseInfo[]; reservations: StockReservation[]; stockMoves: InvMove[]; orders: SalesOrder[] };

export type XlsxSheet = { name: string; rows: (string | number | null | undefined)[][]; widths?: number[] };

// =====================================================================
//  APP CONTEXT
// =====================================================================

/** Toast chuẩn: 3 sắc thái + hành động kèm theo (vd. Hoàn tác) */
export type ToastT = { msg: string; tone: 'teal' | 'orange' | 'red'; action?: { label: string; run: () => void }; id?: number };

export type CashDraft = Omit<CashEntry, 'id' | 'code' | 'at' | 'by' | 'date'> & { date?: string; by?: string };

export type WfDecideArgs = { key: string; kind: ApprovalKind; refId: string; title: string; subject: WfSubject; steps: WfStep[]; idx: number; decision: ApprovalDecision; note?: string; onBehalf?: string; self?: boolean; final?: () => void; reject?: (n: string) => void; needInfo?: (n: string) => void };

export type AppCtx = {
  /** Ghi phiếu thu / chi vào sổ quỹ (phiếu tự sinh có source + sourceId thì không ghi trùng) */
  postCash: (e: CashDraft) => void;
  /** Nền tảng 3A Group: tài khoản quản trị tối cao, chuyển nhanh doanh nghiệp */
  platform: {
    userId: string | null; admins: User[]; setAdmins: Dispatch<SetStateAction<User[]>>; switchTenant: (org: string) => void;
    tenants: TenantReg[]; setTenantReg: (id: string, patch: Partial<TenantReg>, logDetail?: string) => void; logs: PlatformLog[];
    addTenant: (o: Org, plan: TenantPlan, password: string) => Promise<string | null>;
    consoleView: boolean; openConsole: (tab?: ConsoleTab) => void; consoleTab: ConsoleTab; setConsoleTab: (t: ConsoleTab) => void;
    runMigration: (org: string) => void; backupTenant: (org: string, pass: string) => Promise<void>; restoreTenantSnapshot: (org: string, key: string) => void;
    log: (action: string, detail: string, tenant?: string) => void;
    /** v52: mẫu bố cục (Thiết kế giao diện) và nơi áp dụng */
    layouts: LayoutVer[]; setLayouts: Dispatch<SetStateAction<LayoutVer[]>>; layoutAssigns: LayoutAssign[]; setLayoutAssigns: Dispatch<SetStateAction<LayoutAssign[]>>;
    /** v53: trường tùy chỉnh do 3A định nghĩa */
    customFields: CfDef[]; setCustomFields: Dispatch<SetStateAction<CfDef[]>>;
    /** v56: hồ sơ ngành (thuật ngữ, quy trình, mẫu trường / bố cục) do 3A quản lý */
    industryProfiles: IndustryProfile[]; setIndustryProfiles: Dispatch<SetStateAction<IndustryProfile[]>>;
  };
  me: User;
  role: Role;
  loginAt: number | null;
  switchRole: (r: Role) => void;
  logout: () => void;
  now: number | null;
  leads: Lead[];
  setLeads: Dispatch<SetStateAction<Lead[]>>;
  /** v56: tài nguyên của doanh nghiệp (đội thợ, xe, phòng chụp…) dùng cho trường chọn tài nguyên */
  resources: Resource[];
  setResources: Dispatch<SetStateAction<Resource[]>>;
  customers: Customer[];
  setCustomers: Dispatch<SetStateAction<Customer[]>>;
  users: User[];
  setUsers: Dispatch<SetStateAction<User[]>>;
  departments: Department[];
  setDepartments: Dispatch<SetStateAction<Department[]>>;
  /** Ngân sách của năm tài chính đang xem (spent / committed đã tính lại từ dữ liệu) */
  budget: Budget;
  /** v72: các hãng tài trợ của doanh nghiệp (rỗng = không có quỹ hãng), hãng đang xem (ngân sách, chương trình, claim lọc theo hãng này khi có nhiều hãng) */
  sponsors: Sponsor[];
  sponsor: Sponsor | null;
  setSponsor: (code: string) => void;
  /** v72: có phân hệ quỹ hãng VÀ có ít nhất 1 hãng VÀ người dùng được xem phân hệ → mới hiện thông tin MDF ở các màn khác (khách hàng, báo cáo, thanh đầu) */
  mdfOn: boolean;
  budgets: Budget[];
  setBudgets: Dispatch<SetStateAction<Budget[]>>;
  /** Đổi năm tài chính đang xem: quỹ, phân bổ, khoảng ngày lọc chuyển theo */
  setFiscalYear: (fy: number) => void;
  activities: Activity[];
  setActivities: Dispatch<SetStateAction<Activity[]>>;
  setBudget: Dispatch<SetStateAction<Budget>>;
  policy: Policy;
  setPolicy: Dispatch<SetStateAction<Policy>>;
  programs: Program[];
  setPrograms: Dispatch<SetStateAction<Program[]>>;
  claims: Claim[];
  setClaims: Dispatch<SetStateAction<Claim[]>>;
  perms: Perms;
  setPerms: Dispatch<SetStateAction<Perms>>;
  /** Lookup nhóm khách theo mã (suy ra từ segments) */
  segRules: SegmentRules;
  segments: SegmentDef[];
  setSegments: Dispatch<SetStateAction<SegmentDef[]>>;
  categories: BudgetCategory[];
  setCategories: Dispatch<SetStateAction<BudgetCategory[]>>;
  popDocs: PopDocDef[];
  setPopDocs: Dispatch<SetStateAction<PopDocDef[]>>;
  sources: CustomerSource[];
  setSources: Dispatch<SetStateAction<CustomerSource[]>>;
  mktItems: MktItem[];
  setMktItems: Dispatch<SetStateAction<MktItem[]>>;
  company: CompanyInfo;
  setCompany: Dispatch<SetStateAction<CompanyInfo>>;
  quotes: Quote[];
  setQuotes: Dispatch<SetStateAction<Quote[]>>;
  /** Lead theo phạm vi vai trò: BOD & Marketing thấy hết, Trưởng phòng thấy phòng mình, Sales thấy lead được giao */
  myLeads: Lead[];
  /** Bộ lọc ngữ cảnh toàn cục (cột trái): áp lên mọi danh sách lead / khách hàng / đơn xưởng đang hiển thị */
  gf: GlobalFilter;
  setGf: (f: GlobalFilter) => void;
  /** Khách hàng trong phạm vi: Sales chỉ thấy khách mình phụ trách, Trưởng phòng thấy khách của phòng */
  myCustomers: Customer[];
  /** v50.2: đơn bán theo phạm vi dữ liệu của người đang đăng nhập */
  mySales: SalesOrder[];
  /** v55.1: tùy chọn cá nhân của người đang đăng nhập (đồng bộ nhiều thiết bị) và hàm ghi một khóa */
  myPrefs: Record<string, unknown>;
  setMyPref: (key: string, value: unknown) => void;
  skus: SkuItem[];
  setSkus: Dispatch<SetStateAction<SkuItem[]>>;
  warehouses: WarehouseInfo[];
  setWarehouses: Dispatch<SetStateAction<WarehouseInfo[]>>;
  stockVouchers: StockVoucher[];
  setStockVouchers: Dispatch<SetStateAction<StockVoucher[]>>;
  // ---- v32: Zalo Hub, Marketing Hub, AI ----
  zaloConvs: ZaloConv[];
  setZaloConvs: Dispatch<SetStateAction<ZaloConv[]>>;
  zaloMsgs: ZaloMsg[];
  setZaloMsgs: Dispatch<SetStateAction<ZaloMsg[]>>;
  campaigns: Campaign[];
  setCampaigns: Dispatch<SetStateAction<Campaign[]>>;
  contents: MktContent[];
  setContents: Dispatch<SetStateAction<MktContent[]>>;
  banners: BannerSpec[];
  setBanners: Dispatch<SetStateAction<BannerSpec[]>>;
  audiences: Audience[];
  setAudiences: Dispatch<SetStateAction<Audience[]>>;
  automations: Automation[];
  setAutomations: Dispatch<SetStateAction<Automation[]>>;
  autoRuns: AutoRun[];
  setAutoRuns: Dispatch<SetStateAction<AutoRun[]>>;
  kb: KbItem[];
  setKb: Dispatch<SetStateAction<KbItem[]>>;
  mktTasks: MktTask[];
  setMktTasks: Dispatch<SetStateAction<MktTask[]>>;
  briefs: Brief[];
  setBriefs: Dispatch<SetStateAction<Brief[]>>;
  draftProducts: DraftProduct[];
  setDraftProducts: Dispatch<SetStateAction<DraftProduct[]>>;
  socialPosts: SocialPost[];
  /** v37: chỉ tiêu KPI tháng (phòng ban, nhân viên) và ngưỡng đánh giá */
  kpiTargets: KpiTarget[];
  setKpiTargets: Dispatch<SetStateAction<KpiTarget[]>>;
  /** v38: lịch sử phiên bản nội dung (tối đa 20 mốc / bài) và hạn mức AI theo người */
  contentVersions: ContentVersion[];
  setContentVersions: Dispatch<SetStateAction<ContentVersion[]>>;
  /** v38.6: thư viện ảnh marketing (tab Image), tối đa 200 ảnh / doanh nghiệp */
  mktImages: MktImage[];
  setMktImages: Dispatch<SetStateAction<MktImage[]>>;
  aiQuota: AiQuotaCfg;
  setAiQuota: Dispatch<SetStateAction<AiQuotaCfg>>;
  setSocialPosts: Dispatch<SetStateAction<SocialPost[]>>;
  hubCfg: HubCfg;
  setHubCfg: Dispatch<SetStateAction<HubCfg>>;
  /** Tin nhắn của Trợ lý AI trong chat (tác giả 'ai-bot') */
  addBotComment: (c: Omit<RowComment, 'id' | 'at' | 'authorId'>) => void;
  pos: VendorPO[];
  setPos: Dispatch<SetStateAction<VendorPO[]>>;
  /** v66: thẩm quyền Phòng Mua (chỉ Giám đốc / quản trị doanh nghiệp sửa) */
  purchaseCfg: PurchaseCfg;
  setPurchaseCfg: Dispatch<SetStateAction<PurchaseCfg>>;
  /** v66: tạo đề xuất mua hàng (trả về PO đã tạo) và chuyển trạng thái đề xuất / PO (trả false nếu bị chặn, đã báo lỗi) */
  createPurchase: (po: VendorPO, submit: boolean) => VendorPO | null;
  /** given: đề xuất vừa sửa trong cùng lượt bấm (state chưa kịp cập nhật), VD lưu nháp rồi gửi ngay */
  poAction: (id: string, act: PoAct, given?: VendorPO) => boolean;
  /** v69 Chế độ thử nghiệm của doanh nghiệp đang mở (3A bật trong Console) */
  testMode: boolean;
  /** v69 được Sửa / Xóa tự do: đang thử nghiệm và là Giám đốc (hoặc 3A) — khớp app_test_free ở máy chủ */
  testFree: boolean;
  /** v69 Xóa chứng từ thử (chỉ khi testFree; ghi nhật ký). Trả false nếu bị chặn (đã báo lỗi) */
  testRemove: (kind: TestKind, id: string) => boolean;
  /** v69 Sửa tự do đề xuất / PO ở mọi trạng thái (chỉ khi testFree; vẫn ghi lịch sử thay đổi) */
  poTestEdit: (id: string, patch: PoEditable, reason: string) => boolean;
  /** v66: nhập kho nhanh từng phần (tạo 1 đợt hàng và nhập ngay) */
  receivePo: (poId: string, lines: { sku: string; qty: number }[], note?: string) => boolean;
  openPo: string | null;
  setOpenPo: (id: string | null) => void;
  /** v67: lệnh chuyển đổi / tách–ghép; lưu nháp (mới / sửa) và thao tác theo trạng thái (trả false nếu bị chặn, đã báo lỗi) */
  conversionOrders: ConversionOrder[];
  setConversionOrders: Dispatch<SetStateAction<ConversionOrder[]>>;
  saveConversion: (o: ConversionOrder) => ConversionOrder | null;
  /** given: lệnh vừa lưu trong cùng lượt bấm (state chưa kịp cập nhật) */
  convAction: (id: string, act: ConvAct, given?: ConversionOrder) => boolean;
  /** Mở bảng trượt tạo lệnh mới, điền sẵn (VD từ đơn bán thiếu hàng: salesOrderId, salesLineId, targetSku, qty) */
  startConversion: (preset?: Partial<ConversionOrder>) => void;
  convPreset: Partial<ConversionOrder> | null;
  /** v67: tạo nhanh "Kho hàng tháo máy" (nhập vật tư thừa đã qua sử dụng) */
  addUsedWarehouse: () => WarehouseInfo | null;
  openConv: string | null;
  setOpenConv: (id: string | null) => void;
  // ---- Kho: tồn tự do / hàng giữ chỗ ----
  reservations: StockReservation[];
  moves: StockMove[];
  addMoves: (m: Omit<StockMove, 'id'>[]) => void;
  receiveShipment: (poId: string, shipmentId: string) => void;
  deliverReservation: (id: string, qty: number, note: string) => void;
  requestRelease: (id: string, reason: string) => void;
  decideRelease: (id: string, decision: 'RELEASE' | 'KEEP' | 'TRANSFER', note: string, target?: { kind: PoAllocation['kind']; refId: string }) => void;
  reserveFromStock: (sku: string, kind: PoAllocation['kind'], refId: string, qty: number, note: string) => void;
  /** Trưởng phòng của phòng phụ trách đích giữ chỗ, hoặc Giám đốc */
  canRelease: (r: StockReservation) => boolean;
  reopenLead: (id: string) => void;
  // ---- Mẫu & văn bản báo giá / hợp đồng ----
  docTemplates: DocTemplate[];
  setDocTemplates: Dispatch<SetStateAction<DocTemplate[]>>;
  genDocs: GeneratedDoc[];
  setGenDocs: Dispatch<SetStateAction<GeneratedDoc[]>>;
  /** Màn soạn báo giá & hợp đồng: quoteId để sửa một báo giá, focus để mở sẵn tab xem trước */
  /** view = chỉ xem bản đã lưu; không có view với docId = tạo phiên bản mới từ bản đó */
  /** v65: aiDraftId = mở Soạn báo giá điền sẵn từ nháp của Trợ lý AI (AiQuoteDraft) */
  openComposer: (o: { leadId?: string; customerId?: string; docId?: string; quoteId?: string; mode?: 'QUOTE' | 'CONTRACT'; view?: boolean; edit?: boolean; reviseOf?: string; aiDraftId?: string }) => void;
  /** Khoảng thời gian lọc toàn cục */
  range: DateRange;
  setRange: (r: DateRange) => void;
  openLeadForm: (asProject?: boolean, id?: string) => void;
  openPalette: () => void;
  /** Mở cột phải: hỏi trợ lý AI (thống kê trong app) hoặc chat nhanh */
  askAi: (q?: string) => void;
  openHub: (t: 'chat' | 'ai') => void;
  tierRules: TierRule[];
  setTierRules: Dispatch<SetStateAction<TierRule[]>>;
  notify: (msg: string, tone?: ToastT['tone'], action?: ToastT['action']) => void;
  go: (m: Module, query?: string) => void;
  /** Lệnh mở form tạo mới từ Spotlight (vd. 'po.create'); phân hệ đọc bằng useIntent */
  intent: string | null;
  setIntent: (v: string | null) => void;
  presetQuery: string;
  openClaim: (id: string) => void;
  openCustomer: (id: string) => void;
  /** v73: mở đúng bản ghi mà một liên kết ghi (lib/entity.ts, components/entity-link.tsx) */
  openEntity: (ref: import('./entity').EntityRef) => void;
  openProgramForm: (customerId?: string, programId?: string) => void;
  /** v60: opts.prefill điền sẵn (VD từ tra cứu mã số thuế), opts.onSaved nhận khách vừa thêm / sửa */
  openCustomerForm: (id?: string, opts?: CustomerFormOpts) => void;
  canSee: (m: Module) => boolean;
  /** Phân hệ được bật cho doanh nghiệp (gói Thương mại / Sản xuất) */
  moduleOn: (m: Module) => boolean;
  // ---- Trung tâm phê duyệt ----
  approvalLogs: ApprovalLog[];
  logDecision: (e: Omit<ApprovalLog, 'id' | 'at' | 'deciderId'>) => void;
  // ---- Bảo mật & dữ liệu ----
  auditLogs: AuditLog[];
  audit: (action: string, detail: string, level?: AuditLevel) => void;
  security: SecurityPolicy;
  setSecurity: Dispatch<SetStateAction<SecurityPolicy>>;
  dataInfo: { version: number; savedAt: number | null; bytes: number; snapshots: { key: string; version: number; at: number }[] };
  exportData: () => Record<string, unknown>;
  importData: (data: Record<string, unknown>, fromVersion: number) => void;
  restoreSnapshot: (key: string) => void;
  // ---- Sản xuất & lắp đặt ----
  org: Org;
  jobs: Job[];
  setJobs: Dispatch<SetStateAction<Job[]>>;
  receipts: Receipt[];
  setReceipts: Dispatch<SetStateAction<Receipt[]>>;
  stockItems: StockItem[];
  setStockItems: Dispatch<SetStateAction<StockItem[]>>;
  stockMoves: InvMove[];
  setStockMoves: Dispatch<SetStateAction<InvMove[]>>;
  /** v65: báo cáo hao hụt / lỗi vật tư; nháp báo giá do Trợ lý AI tạo */
  materialIssues: MaterialIssue[];
  setMaterialIssues: Dispatch<SetStateAction<MaterialIssue[]>>;
  aiQuoteDrafts: AiQuoteDraft[];
  setAiQuoteDrafts: Dispatch<SetStateAction<AiQuoteDraft[]>>;
  cashEntries: CashEntry[];
  setCashEntries: Dispatch<SetStateAction<CashEntry[]>>;
  /** v58: yêu cầu xuất hóa đơn (bảng riêng) và bút toán đã ghi sổ */
  invoiceRequests: InvoiceReq[];
  setInvoiceRequests: Dispatch<SetStateAction<InvoiceReq[]>>;
  journalEntries: JEntry[];
  setJournalEntries: Dispatch<SetStateAction<JEntry[]>>;
  /** v58: kế toán xuất hóa đơn (số / ký hiệu / ngày / tệp) hoặc trả lại; hủy hóa đơn đã xuất */
  issueInvoice: (reqId: string, ok: boolean, p: { invoice?: InvoiceInfo; files?: SaleFile[]; reason?: string }) => boolean;
  cancelInvoice: (reqId: string, reason: string) => boolean;
  priceItems: PriceItem[];
  setPriceItems: Dispatch<SetStateAction<PriceItem[]>>;
  mfgConfig: MfgConfig;
  setMfgConfig: Dispatch<SetStateAction<MfgConfig>>;
  /** Mở đơn hàng công trình (ngăn chi tiết) */
  openJob: (id: string | null) => void;
  workOrders: WorkOrder[];
  setWorkOrders: Dispatch<SetStateAction<WorkOrder[]>>;
  installJobs: InstallJob[];
  setInstallJobs: Dispatch<SetStateAction<InstallJob[]>>;
  canDo: (a: Action) => boolean;
  userName: (id?: string) => string;
  dept: (code?: DeptCode) => Department | undefined;
  routableDepts: Department[];
  /** MKT phân lead về phòng ban (thủ công, không còn phân tự động) */
  routeLeads: (ids: string[], dept: DeptCode, base?: Lead[]) => void;
  getflyOrders: GetflyOrderRec[];
  setGetflyOrders: Dispatch<SetStateAction<GetflyOrderRec[]>>;
  getfly: GetflyConfig;
  setGetfly: Dispatch<SetStateAction<GetflyConfig>>;
  getflyLogs: GetflyLog[];
  addGetflyLog: (l: Omit<GetflyLog, 'id' | 'at'>) => void;
  winLead: (id: string, quoteId: string) => void;
  /** v44: chốt báo giá nháp (khách lẻ), tự thêm khách vào CRM */
  winDraftQuote: (quoteId: string) => void;
  /** v48: quy trình & phê duyệt */
  wfAll: WfDef[];
  setWfDefs: Dispatch<SetStateAction<WfDef[]>>;
  wfRuns: WfRun[];
  setWfRuns: Dispatch<SetStateAction<WfRun[]>>;
  wfPolicy: WfPolicy;
  setWfPolicy: Dispatch<SetStateAction<WfPolicy>>;
  wfDelegations: WfDelegation[];
  setWfDelegations: Dispatch<SetStateAction<WfDelegation[]>>;
  wfCtx: () => WfCtx;
  wfDef: (key: string) => WfDef | undefined;
  /** Một bước duyệt: chưa phải bước cuối thì ghi tiến trình và báo người duyệt bước sau; bước cuối thì chạy hành động duyệt của nghiệp vụ */
  wfDecide: (o: WfDecideArgs) => void;
  /** Đề nghị tự tạo: gửi mới / gửi lại sau khi bổ sung; hoàn tất khi duyệt bước cuối */
  wfSubmit: (key: string, title: string, form: Record<string, string>, files: Record<string, { name: string; url: string }[]>, runId?: string) => WfRun | null;
  wfFinishRequest: (runId: string) => void;
  openRequest: (runId: string) => void;
  reqOpen: string | null;
  setReqOpen: (id: string | null) => void;
  /** Duyệt phiếu kho: cập nhật tồn, ghi thẻ kho */
  approveVoucher: (id: string) => boolean;
  /** Người duyệt bước đầu của quy trình (để gửi thông báo khi tạo yêu cầu) */
  wfFirstApprovers: (key: string, s: WfSubject) => User[];
  /** v46: đơn bán */
  salesOrders: SalesOrder[];
  setSalesOrders: Dispatch<SetStateAction<SalesOrder[]>>;
  /** Lưu đơn mới (tự cấp mã), trả về đơn đã lưu */
  saveSale: (o: Omit<SalesOrder, 'id' | 'code' | 'createdAt'> & { id?: string; code?: string; createdAt?: number }) => SalesOrder;
  /** Xuất kho đơn: dùng hàng đã giữ chỗ cho khách / dự án trước, phần còn lại lập phiếu xuất kho */
  issueSale: (id: string, given?: SalesOrder) => boolean;
  /** v49: luồng kho */
  requestSaleIssue: (id: string, given?: SalesOrder) => boolean;
  approveSaleVoucher: (v: StockVoucher) => boolean;
  approveSaleReturn: (v: StockVoucher) => boolean;
  saleVoucherUndo: (v: StockVoucher) => void;
  requestSaleInvoice: (id: string, amount: number, note?: string, extra?: Pick<SaleInvReq, 'buyer' | 'items'>) => void;
  decideSaleInvoice: (id: string, reqId: string, ok: boolean, text: string) => void;
  /** Đơn vừa lưu: thu tiền và / hoặc xuất kho ngay */
  completeSale: (o: SalesOrder, pay: { amount: number; method: 'CASH' | 'BANK' } | null, issue: boolean) => void;
  /** Giao trước phần có sẵn: tách phần thiếu sang đơn giao sau */
  splitSale: (id: string) => void;
  /** Đề xuất mua phần thiếu: lập phiếu đặt hàng nhà cung cấp, hàng về tự giữ chỗ cho khách */
  purchaseForSale: (id: string) => void;
  /** Ghi nhận tiền khách trả; kế toán xác nhận mới vào sổ quỹ */
  addSalePayment: (id: string, amount: number, method: 'CASH' | 'BANK', given?: SalesOrder, extra?: SalePayExtra) => void;
  confirmSalePayment: (id: string, payId: string) => void;
  /** v51.2: một phiếu quỹ thu / hoàn tiền cho nhiều đơn (kế toán lập ở Thu chi) */
  saleCashMulti: (allocs: { id: string; amount: number }[], method: 'CASH' | 'BANK', extra: SalePayExtra & { files?: CashFile[] }) => boolean;
  /** v51.2: lập phiếu nhập trả (chờ kho duyệt) cho phần hàng đã xuất của đơn */
  requestSaleReturn: (id: string) => boolean;
  setSaleStatus: (id: string, status: SaleStatus, reason?: string) => void;
  /** Bán hàng › mở đơn (từ báo giá / khách hàng) */
  openSale: string | null;
  setOpenSale: (id: string | null) => void;
  /** Mở hộp chọn phiên bản báo giá để chốt đơn */
  openWin: (leadId: string) => void;
  syncLeadToGetfly: (leadId: string) => void;
  recomputeLinked: (orders: GetflyOrderRec[], customerIds?: string[]) => void;
  // ---- Phân lead 2 bước, báo giá, Chốt đơn / Trượt ----
  assignLead: (leadId: string, repId: string) => void;
  submitQuote: (leadId: string) => void;
  markLost: (leadId: string, reason: LostReason, note: string) => void;
  // ---- Thông báo đa kênh ----
  notices: Notice[];
  markNoticeRead: (id?: string) => void;
  ringKey: number;
  dispatch: (event: NotifyEvent, p: { lead?: Lead; title?: string; body?: string; module?: Module; to?: User; toAll?: User[] }) => string[];
  msgLogs: MsgLog[];
  addMsgLog: (l: Omit<MsgLog, 'id' | 'at'>) => void;
  emailCfg: EmailConfig;
  setEmailCfg: Dispatch<SetStateAction<EmailConfig>>;
  zns: ZnsConfig;
  setZns: Dispatch<SetStateAction<ZnsConfig>>;
  notifyRules: Record<NotifyEvent, Channel[]>;
  setNotifyRules: Dispatch<SetStateAction<Record<NotifyEvent, Channel[]>>>;
  // ---- Tài liệu ----
  docs: DocItem[];
  /** Bình luận / @mention theo dòng */
  comments: RowComment[];
  patchComment: (id: string, fn: (c: RowComment) => RowComment) => void;
  channels: ChatChannel[];
  posts: Post[];
  setPosts: Dispatch<SetStateAction<Post[]>>;
  setChannels: Dispatch<SetStateAction<ChatChannel[]>>;
  /** Đánh dấu đã đọc theo kênh chat (lưu theo trình duyệt) */
  chatSeen: Record<string, number>;
  markChatSeen: (k: string) => void;
  addComment: (c: Omit<RowComment, 'id' | 'at' | 'authorId'>, title: string) => void;
  setDocs: Dispatch<SetStateAction<DocItem[]>>;
  acceptLead: (id: string) => void;
};

/** Chuyển chế độ xem (Bảng / Kanban / Gantt / Lịch): nút phân đoạn nổi bật có icon */
export type ViewKind = 'table' | 'board' | 'gantt';

/** Bảng dữ liệu: cột tiền / số lượng căn phải (td có text-right) thì tiêu đề cột tự căn phải theo, hoặc chỉ định qua `right` */
export type SortVal = string | number | undefined | null;

export type SortState = { col: number; dir: 1 | -1 } | null;

export type TableSort = { sort: SortState; sortable: number[]; onSort: (col: number) => void };

/** Thao tác hàng loạt riêng của bảng (nhận khóa các dòng đã chọn) */
export type TableBulk = { label: string; icon?: typeof Wallet; danger?: boolean; run: (keys: string[]) => void };

// =====================================================================
//  IMPORT CSV — dùng chung cho Lead và Khách hàng
// =====================================================================

export type ParseResult<T> = { ok: true; item: T } | { ok: false; error: string };

export type ImportSpec<T> = {
  title: string;
  templateName: string;
  headers: string[];
  sample: string[];
  parseRow: (r: Record<string, string>, line: number) => ParseResult<T>;
  onImport: (items: T[]) => void;
};

// =====================================================================
//  THÔNG BÁO ĐA KÊNH, EMAIL SMTP, ZALO ZNS, KHO TÀI LIỆU — kiểu & dữ liệu mẫu
// =====================================================================

export type Channel = 'INAPP' | 'ZNS' | 'EMAIL';

export type NotifyEvent = 'LEAD_ROUTED' | 'LEAD_ASSIGNED' | 'SLA_BREACH' | 'QUOTE_OVERDUE' | 'CLAIM_UPDATE' | 'STOCK_RELEASE' | 'CONTRACT_APPROVAL' | 'ACTIVITY_APPROVAL' | 'QUOTE_APPROVAL' | 'PROGRAM_APPROVAL' | 'APPROVAL_RESULT' | 'MONTHLY_REPORT';

export type NoticeKind = 'LEAD' | 'SLA' | 'QUOTE' | 'CLAIM' | 'STOCK' | 'DOC' | 'SYSTEM' | 'MENTION';

/** Bình luận theo từng dòng dữ liệu (lead, dự án, khách hàng, đơn xưởng...) kèm @nhắc tên đồng nghiệp */
export type CommentEntity = 'lead' | 'customer' | 'job' | 'po' | 'channel' | 'post';

/** v27 — Bảng tin nội bộ (Bàn làm việc). Bình luận dùng chung RowComment (entity 'post') */
export type PostKind = 'POST' | 'ANNOUNCE' | 'IDEA' | 'POLL';

export type PollOption = { id: string; text: string; votes: string[] };

export type Post = {
  id: string; kind: PostKind; authorId: string; at: number; text: string; files?: ChatFile[];
  likes: string[]; pinned?: { by: string; at: number }; hidden?: { by: string; at: number }; editedAt?: number;
  poll?: { options: PollOption[]; multi: boolean; closesAt?: string };
  /** v38.8: cảm xúc / hoạt động, gắn thẻ đồng nghiệp, địa điểm, người đã xem, bài gốc được chia sẻ, cảm xúc khác ngoài Thích */
  feeling?: { emoji: string; label: string; verb: 'feel' | 'act' }; tagged?: string[]; place?: string; views?: string[]; sharedId?: string; reacts?: Record<string, string[]>;
};

export type ChatFile = { name: string; url: string; size: number; type: string };

export type RowComment = {
  id: string; entity: CommentEntity; entityId: string; text: string; authorId: string; at: number; mentions: string[]; module: Module; files?: ChatFile[];
  /** Trả lời trong chủ đề (thread) của tin gốc */
  parentId?: string;
  /** Phản ứng nhanh: emoji -> danh sách người thả */
  reactions?: Record<string, string[]>;
  /** Tin được ghim lên đầu kênh */
  pinned?: { by: string; at: number };
};

/** Nhóm chat (kênh dự án / phòng ban). Tin nhắn trực tiếp không cần bản ghi: mã kênh dm:<id1>:<id2> */
export type ChatChannel = { id: string; name: string; desc?: string; members: string[]; createdBy: string; at: number };

export type Notice = { id: string; at: number; kind: NoticeKind; title: string; body: string; read: boolean; module?: Module; to?: string; /** v48: mã người nhận */ toIds?: string[] };

export type MsgLog = { id: string; at: number; channel: 'ZNS' | 'EMAIL'; to: string; subject: string; ok: boolean; detail: string };

export type EmailProvider = 'RESEND' | 'SENDGRID' | 'GMAIL' | 'SMTP';

export type EmailConfig = {
  enabled: boolean;
  provider: EmailProvider;
  host: string;
  port: number;
  secure: boolean;
  username: string;
  password: string;
  fromName: string;
  fromEmail: string;
  replyTo: string;
  reportRecipients: string;
  reportDay: number;
};

export type ZnsTemplateKey = 'LEAD_ROUTED' | 'LEAD_ASSIGNED' | 'QUOTE_OVERDUE';

export type ZnsConfig = { enabled: boolean; appId: string; secretKey: string; oaId: string; templates: Record<ZnsTemplateKey, string> };

export type DocCategory = 'POLICY' | 'MDF_RULES' | 'KPI' | 'PROFILE';

/** 'ALL' | 'BOD_ACC' | mã phòng ban (chỉ phòng đó xem) */
export type DocVisibility = string;

export type DocItem = {
  id: string;
  title: string;
  category: DocCategory;
  visibility: DocVisibility;
  ownerId: string;
  updatedAt: string; // ISO Y-m-d
  version: string;
  format: 'PDF' | 'DOCX' | 'XLSX' | 'PPTX';
  sizeKb: number;
  summary: string;
  tags: string[];
  url?: string;
};

// =====================================================================
//  KHOẢNG THỜI GIAN TOÀN CỤC & THANH BỘ LỌC DÙNG CHUNG
//  Bộ chọn ngày trên tiêu đề trang và các nút Năm / Q1–Q4 cùng ghi vào ctx.range
// =====================================================================

export type Period = 'YEAR' | 'Q1' | 'Q2' | 'Q3' | 'Q4';

export type Opt = { value: string; label: string };

// =====================================================================
//  CỘNG TÁC THEO NGỮ CẢNH: bình luận + @nhắc tên ngay trên từng dòng bảng
// =====================================================================

/** Liên kết sâu trong chat: #MÃ (dự án, khách hàng, đơn xưởng, PO, claim) hoặc #Báo-cáo — bấm là mở đúng số liệu */
export type DeepLink = { token: string; label: string; sub: string; open: () => void };

export type MenuItem = { label: string; icon?: typeof Wallet; onClick: () => void; danger?: boolean; disabled?: boolean };

// =====================================================================
//  BẢNG LỆNH ⌘K / Ctrl+K — tìm nhanh và thao tác nhanh
// =====================================================================

export type PaletteItem = { id: string; group: string; label: string; sub?: string; icon: typeof Wallet; run: () => void; keys?: string; cmd?: boolean };

export type ConfirmState = { title: string; message: ReactNode; blocked?: string; confirmLabel?: string; onConfirm: () => void };

export type FieldSpec = {
  key: string;
  label: string;
  type: 'text' | 'number' | 'money' | 'select' | 'checkbox' | 'color' | 'multi';
  options?: Opt[];
  hint?: string;
  wide?: boolean;
};

// =====================================================================
//  LEAD: THÊM / SỬA (kèm tải file nhu cầu)
// =====================================================================

export type LeadForm = { company: string; contact: string; phone: string; taxCode: string; email: string; segment: Segment; source: Source; region: Region; province: string; boqValue: number; boqNote: string; attachments: Attachment[] };

// =====================================================================
//  TỔNG QUAN — 3 tab theo sơ đồ: Data MKT | Khách hàng & Dự án | Quỹ MDF
// =====================================================================

// =====================================================================
//  PHÂN TÍCH DỰ ĐOÁN (thống kê trong app, không gửi dữ liệu ra ngoài)
//  - Dự báo doanh thu 3 tháng: pipeline có trọng số theo tỷ lệ chốt lịch sử + phần doanh số từ lead chưa phát sinh
//  - Cảnh báo thông minh: rủi ro trễ SLA theo tải nhân sự, chi phí MDF bất thường, công nợ, tồn kho, hạn nộp claim...
// =====================================================================

export type Insight = { id: string; tone: 'red' | 'orange' | 'blue'; title: string; detail: string; go?: Module; goLabel?: string };

export type Forecast = {
  months: { key: string; label: string; actual?: number; forecast?: number; pipeline?: number; low?: number; high?: number }[];
  next3: number; low3: number; high3: number; winRate: number; cycleDays: number; runRate: number; openDeals: number; samples: number;
  confidence: 'Thấp' | 'Trung bình' | 'Cao';
};

// =====================================================================
//  BẢNG ĐIỀU KHIỂN CÁ NHÂN HÓA: kéo-thả sắp xếp, ẩn / hiện, đổi kích thước widget (lưu theo người dùng)
// =====================================================================

/** Widget chuẩn: tiêu đề · kỳ dữ liệu · ĐVT · "Số liệu tính đến … · Tải lại" (period 'range' = theo kỳ đang chọn trên header) */
export type WidgetDef = { id: string; title: string; node: ReactNode; size: 4 | 6 | 8 | 12; period?: string; unit?: string };

export type WidgetPref = { id: string; size: 4 | 6 | 8 | 12; hidden?: boolean };

// =====================================================================
//  AI & TÍCH HỢP MÁY CHỦ (v32): cấu hình, gọi route /api, ngữ cảnh dữ liệu, kiến thức chính sách
//  - Khóa API (Claude, OpenAI, Zalo OA, ZNS) chỉ nằm ở biến môi trường máy chủ; trình duyệt chỉ biết đã cấu hình hay chưa.
//  - Không có máy chủ / chưa cấu hình: mọi tính năng chạy chế độ mô phỏng hoặc bộ phân tích cục bộ, ghi rõ trên giao diện.
// =====================================================================

/** v63: thêm Gemini (Google) */
export type AiProviderId = 'ANTHROPIC' | 'OPENAI' | 'GEMINI';
export type AiProviderPref = 'AUTO' | AiProviderId;

export type ZnsTpl = { id: string; name: string; templateId: string; params: { key: string; source: string }[] };

export type HubCfg = {
  ai: { enabled: boolean; provider: AiProviderPref; anthropicModel: string; openaiModel: string; /** v63: trống = mô hình mặc định của máy chủ */ geminiModel?: string; maskPii: boolean; features: { copilot: boolean; chat: boolean; visual: boolean; writer: boolean; brief: boolean; image: boolean; extract: boolean };
    /** v38: cụm sáo dùng để chấm Human Score (trống = danh sách mặc định) */
    cliches?: string[] };
  /** v38.2: biến thể nội dung / hình ảnh (ẩn, thêm, mặc định, bộ cài sẵn) */
  content?: Partial<ContentVariantCfg>;
  zalo: { oaName: string; oaId: string; autoLink: boolean; salesSeeAll: boolean; replyMinutes: number; quickReplies: string[]; znsTemplates: ZnsTpl[] };
  brief: { enabled: boolean; hour: number };
  /** v35: kênh truyền thông hiển thị ở Bàn làm việc */
  social?: SocialCfg;
};

export type ServerStatus = { email?: boolean; /** v60: máy chủ bật tra cứu mã số thuế */ tax?: boolean; checked: boolean; reachable: boolean; ai: { anthropic: boolean; openai: boolean; /** v63 */ gemini?: boolean; /** v63: nhà cung cấp máy chủ chọn khi doanh nghiệp để "Tự động" */ auto?: AiProviderId | null }; images: boolean; models: { anthropic: string; openai: string; /** v63 */ gemini?: string; image?: string; /** v56.0.1 mô hình ảnh chế độ chi tiết cao */ imageDetail?: string }; zalo: { oa: boolean; webhook: boolean }; cloud: boolean; social?: { facebook: boolean; zalo: boolean; youtube: boolean } };

export type AiCall = { system?: string; prompt: string; history?: { role: 'user' | 'assistant'; content: string }[]; image?: { mediaType: string; data: string }; maxTokens?: number };

export type AiAnswer = { ok: true; text: string; provider: AiProviderId; model: string } | { ok: false; error: string };

// ---------------------------------------------------------------------
//  Kiến thức cho AI: quy định, chính sách (có thể kèm quy tắc tính toán)
// ---------------------------------------------------------------------
export type KbRule = { kind: 'DEALER_GROWTH_BONUS'; minGrowthPct: number; stepRevenue: number; bonusPerStep: number; base: 'INCREASE' | 'ABOVE_THRESHOLD' };

export type KbItem = { id: string; title: string; body: string; tags: string[]; rule?: KbRule; updatedAt: number; updatedBy?: string };

export type MdfMonth = { key: string; label: string; out: number; inflow: number; pendingEnd: number; balanceEnd: number };

export type SlaRisk = { lead: Lead; score: number; reasons: string[]; dueIn: number | null };

// ---------------------------------------------------------------------
//  Liên kết hội thoại với khách hàng / đơn hàng / dự án
// ---------------------------------------------------------------------
export type ZaloLinkKind = 'customer' | 'lead' | 'job' | 'quote' | 'po';

export type ZaloLink = { kind: ZaloLinkKind; id: string; auto?: boolean };

export type ZaloConvStatus = 'OPEN' | 'PENDING' | 'CLOSED';

export type ZaloConv = {
  id: string; channel: 'ZALO'; zaloUserId: string; displayName: string; avatar?: string; phone?: string; address?: string;
  lastAt: number; lastText?: string; unread?: number; status: ZaloConvStatus; followed?: boolean; assignee?: string;
  tags?: string[]; links?: ZaloLink[]; createdAt?: number; demo?: boolean; firstReplyAt?: number;
};

export type ZaloMsg = {
  id: string; convId: string; dir: 'IN' | 'OUT' | 'NOTE' | 'EVENT'; kind: 'text' | 'image' | 'file' | 'sticker' | 'link' | 'event' | 'zns';
  text: string; url?: string; at: number; by?: string; status?: 'SENT' | 'FAILED' | 'DEMO' | 'SENDING'; error?: string; zaloMsgId?: string; ai?: boolean;
};

export type LinkHit = { kind: ZaloLinkKind; id: string; label: string; sub: string; score: number; why: string };

// =====================================================================
//  TÌM KIẾM BẰNG HÌNH ẢNH (Visual Reverse Search): ảnh mẫu tủ bếp, bản vẽ CAD / SketchUp (xuất ảnh), phụ kiện 3M
//  - Cục bộ: so khớp ảnh với ảnh sản phẩm / ảnh công trình đã lưu (dHash + biểu đồ màu) và tên file.
//  - Có AI: gửi ảnh + danh mục (SKU, hạng mục báo giá, vật tư, đơn hàng) để AI nhận diện và đối chiếu.
// =====================================================================

export type VsKind = 'SKU' | 'PRICE' | 'STOCK' | 'JOB' | 'LEAD';

export type VsHit = { kind: VsKind; id: string; code: string; name: string; sub?: string; score: number; why: string; img?: string };

export type ImgFeat = { hash: boolean[]; hist: number[] };

// ---------------------------------------------------------------------
//  Bản tin điều hành mỗi sáng cho BOD
// ---------------------------------------------------------------------
export type Brief = { id: string; date: string; at: number; by?: string; provider?: string; auto?: boolean; text?: string; kpis: { label: string; value: string; tone?: 'red' | 'teal' }[]; sections: { title: string; items: string[] }[] };

// ---------------------------------------------------------------------
//  Soạn thảo bằng AI: email báo giá, tin chăm sóc, kịch bản Zalo OA, quảng cáo, thông cáo báo chí, ZNS
// ---------------------------------------------------------------------
export type WriterPreset = 'QUOTE_EMAIL' | 'CARE_MSG' | 'ZALO_OA' | 'AD_POST' | 'PRESS' | 'ZNS';

export type ZFilter = 'ALL' | 'UNREAD' | 'MINE' | 'UNASSIGNED' | 'CLOSED';

// =====================================================================
//  MARKETING HUB: lịch chiến dịch, ngân sách & ROI theo kênh, Content Studio (AI), thiết kế banner,
//  phân khúc khách hàng (micro-segmentation) và kịch bản tự động gửi Zalo ZNS / Zalo OA / SMS
// =====================================================================

export type MktChannel = 'ZALO_OA' | 'ZNS' | 'SMS' | 'FACEBOOK' | 'GOOGLE' | 'TIKTOK' | 'EMAIL' | 'EVENT' | 'WEBSITE';

export type CampaignStatus = 'PLANNED' | 'RUNNING' | 'PAUSED' | 'DONE';

export type Campaign = {
  id: string; code: string; name: string; channels: MktChannel[]; start: string; end: string; budget: number; spent: number; status: CampaignStatus;
  ownerId?: string; goal?: string; targetLeads?: number; audienceId?: string; manualLeads?: number; manualRevenue?: number; note?: string; createdAt: number;
  /** v33: yêu cầu nội dung / hình ảnh để giao AI ngay khi tạo chiến dịch */
  textPrompt?: string; imagePrompt?: string;
  /** v38.6: kênh AI soạn bài đầu tiên + thông số kênh / biến thể (giống Nhiệm vụ nội dung) */
  aiChannel?: MktChannel; settings?: Record<string, StSettingValue>;
};

export type MktContentType = 'AD_POST' | 'PRESS' | 'ZALO_OA' | 'ZNS' | 'QUOTE_EMAIL' | 'CARE_MSG';

export type ContentStatus = 'DRAFT' | 'REVIEW' | 'APPROVED' | 'PUBLISHED';

export type MktContent = {
  id: string; title: string; type: MktContentType; campaignId?: string; body: string; status: ContentStatus; ownerId?: string; updatedAt: number; by?: string; approvedBy?: string;
  /** v33: Studio — kênh, prompt, dàn ý dạng khối kèm ảnh theo tiểu mục, kết quả phân tích tiêu đề, việc AI chạy nền, nhiệm vụ trên lịch */
  channel?: MktChannel; textPrompt?: string; imagePrompt?: string; tone?: string; blocks?: ContentBlock[]; titleReport?: TitleReport; aiJob?: AiJob; step?: number; taskId?: string;
  /** v37: Studio đa kênh — kênh xuất bản (website | facebook | zalo | google-maps), đoạn mở đầu, cài đặt riêng của kênh */
  platform?: string; sapo?: string; settings?: Record<string, StSettingValue>;
  /** v56.2: ngữ cảnh riêng của nhiệm vụ (sản phẩm trọng tâm + trường tùy chỉnh: nhãn và giá trị) gửi kèm khi AI soạn bài / tạo ảnh */
  aiCtx?: { text: string; image: string };
  /** v56.3: ảnh tham chiếu tải lên của nhiệm vụ (ưu tiên trước ảnh sản phẩm khi tạo ảnh) */
  refImages?: RefImage[];
  /** v38: tài liệu TipTap của Workspace (blocks vẫn được ghi song song để bản cũ đọc được) */
  doc?: JSONContent;
  /** v38.3: người / lúc gửi duyệt, ghi chú trả về sửa, lúc duyệt */
  submittedBy?: string; submittedAt?: number; reviewNote?: string; approvedAt?: number;
};

export type BannerSize = 'FB' | 'SQUARE' | 'STORY' | 'ZALO' | 'WEB';

export type BannerSpec = {
  id: string; name: string; size: BannerSize; layout: 'LEFT' | 'CENTER' | 'SPLIT'; bg: string; bg2: string; accent: string; ink: string;
  headline: string; sub: string; cta: string; bgImage?: string; productImage?: string; showLogo: boolean; campaignId?: string; thumb?: string; updatedAt: number;
};

export type AudBase = 'CUSTOMER' | 'LEAD';

export type AudOp = 'eq' | 'neq' | 'contains' | 'gte' | 'lte';

export type AudRule = { field: string; op: AudOp; value: string };

export type Audience = { id: string; name: string; base: AudBase; match: 'ALL' | 'ANY'; rules: AudRule[]; createdAt: number };

export type AutoTrigger = 'LEAD_NEW' | 'QUOTE_NO_REPLY' | 'JOB_WON' | 'ZALO_FOLLOW' | 'INACTIVE_CUSTOMER' | 'AUDIENCE';

export type AutoChannel = 'ZNS' | 'ZALO_OA' | 'SMS' | 'MESSENGER' | 'EMAIL';

export type AutoStep = { id: string; wait: number; channel: AutoChannel; znsId?: string; text: string };

export type Automation = { id: string; name: string; active: boolean; dryRun: boolean; trigger: AutoTrigger; days: number; audienceId?: string; steps: AutoStep[]; createdAt: number; activatedAt?: number };

export type AutoSubject = { kind: 'customer' | 'lead' | 'job' | 'zalo'; id: string; name: string; phone?: string; zaloUserId?: string; customerId?: string };

export type AutoRun = { id: string; wfId: string; subject: AutoSubject; step: number; nextAt: number; status: 'ACTIVE' | 'DONE' | 'FAILED' | 'STOPPED'; startedAt: number; log: { at: number; step: number; channel: AutoChannel; ok: boolean; detail: string }[] };

// ---------------- Phân khúc khách hàng ----------------
export type AudField = { key: string; label: string; type: 'select' | 'number' | 'text' | 'bool'; options?: (app: AppCtx) => [string, string][]; get: (r: Customer | Lead, app: AppCtx) => string | number | boolean };

// ---------------- Trang Marketing Hub ----------------
export type MktTab = 'calendar' | 'content' | 'image' | 'roi' | 'automation';

// ---------------------------------------------------------------------
//  v33: AI CONTENT & VISUAL STUDIO — phân tích tiêu đề, dàn ý dạng khối kéo thả, viết từng phần, ảnh minh họa theo tiểu mục
// ---------------------------------------------------------------------
export type ContentImage = { url: string; prompt: string; by: string; at: number; alt?: string; referenceUrl?: string; strength?: number; brandPalette?: boolean; watermarked?: boolean; model?: string };

export type ContentBlock = { id: string; level: 2 | 3; heading: string; points: string; body: string; imagePrompt?: string; image?: ContentImage; imageHistory?: ContentImage[] };

export type TitleReport = { score: number; seo: { score: number; notes: string[] }; social: { score: number; notes: string[] }; tips: string[]; suggestions: string[]; by: string; at: number };

export type AiJob = { status: 'QUEUED' | 'RUNNING' | 'DONE' | 'FAILED'; by: string; at: number; step?: string; error?: string; images?: boolean };

export type ImgAspect = 'landscape' | 'square' | 'portrait';

// ---------------------------------------------------------------------
//  v33: LỊCH CHIẾN DỊCH = BẢNG KẾ HOẠCH THỰC THI: nhiệm vụ nội dung theo ngày, giao cho AI, trạng thái màu
// ---------------------------------------------------------------------
export type TaskStatus = 'PLAN' | 'AI_QUEUED' | 'AI_DONE' | 'APPROVED' | 'PUBLISHED';

export type MktTask = { id: string; date: string; title: string; campaignId?: string; channel: MktChannel; contentType: MktContentType; textPrompt: string; imagePrompt: string; status: TaskStatus; ownerId?: string; contentId?: string; createdAt: number;
  /** v38: kênh Studio + thông số SEO / kênh + brief (giống Bước 1 của Content Studio), AI dùng khi soạn */
  platform?: string; settings?: StSettings;
  /** v56.2: sản phẩm / dịch vụ trọng tâm (mã SKU) — ảnh và thông số tự sang Bước 2, 3 và ngữ cảnh gửi AI */
  productSku?: string;
  /** v56.2: trường tùy chỉnh do 3A định nghĩa (entity 'content_task'), bố cục 3 bước ở 3A Studio */
  cf?: Record<string, CfVal>;
  /** v56.3: ảnh tham chiếu tải tự do (kho tệp riêng crm-attach; không ghi vào danh mục sản phẩm). Cộng với ảnh sản phẩm tối đa 2 ảnh */
  refImages?: RefImage[] };

/** v56.3 Ảnh tham chiếu tải lên: url 'attach:<đường dẫn>' (kho riêng tư) hoặc ảnh nén nhỏ khi chạy trên máy không có máy chủ */
export type RefImage = { id: string; url: string; path?: string; name: string; size: number };

export type CalView = 'calendar' | 'list' | 'board';

// =====================================================================
//  AI CONTENT STUDIO v37 — soạn bài đa kênh 4 bước (Strategy theo kênh), split-view, img2img, chấm SEO
//  Thêm kênh mới = thêm 1 hằng PlatformStrategy và đưa vào stPlatforms(); lõi Studio không đổi.
// =====================================================================

/** Store nhỏ thay Zustand (không thêm thư viện): component đăng ký đúng lát state qua selector */
export type StStore<T> = { getState: () => T; setState: (p: Partial<T> | ((s: T) => Partial<T>)) => void; subscribe: (l: () => void) => () => void };

// ---- studio/types.ts ----
/** Dữ liệu bài viết: trung lập với kênh. Kênh chỉ quyết định CÁCH dựng prompt, kiểm SEO và xuất bản. */
export type StSettingValue = string | number | boolean | string[] | null;

export type StSettings = Record<string, StSettingValue>;

export interface StImageAsset {
  url: string;               // data URL (đã thu nhỏ) hoặc URL Storage sau khi lưu
  prompt: string;
  alt: string;
  referenceUrl?: string;     // ảnh tham chiếu đã dùng (img2img)
  strength?: number;         // 0 = bám sát ảnh gốc, 1 = sáng tạo tự do
  brandPalette: boolean;
  watermarked: boolean;
  model?: string;
  createdAt: number;
}

export interface StSection {
  id: string;
  level: 2 | 3;
  title: string;
  body: string;              // Markdown nhẹ (đoạn, **đậm**, gạch đầu dòng) — Step 4 chuyển thành block editor
  image?: StImageAsset;
}

export interface StArticle {
  id: string;
  platform: string;          // id của PlatformStrategy
  title: string;
  sapo: string;              // đoạn mở đầu (Website: sapo; Facebook/Zalo: hook; Maps: 100 ký tự đầu)
  sections: StSection[];
  settings: StSettings;        // giá trị form động của kênh đang chọn
  updatedAt: number;
  /** v38: nội dung dạng tài liệu TipTap (nguồn chính ở Workspace); sections được suy ra từ doc */
  doc?: JSONContent;
}

export interface StCompany { name: string; address: string; phone: string; website?: string; hotline?: string; /** Lĩnh vực kinh doanh (đưa vào prompt), lấy từ cấu hình doanh nghiệp */ sector?: string }

export type StStepId = 1 | 2 | 3 | 4;

// ---- studio/platforms/types.ts ----

/**
 * Strategy cho một kênh phân phối. Lõi Studio (4 bước, store, editor, sidebar) chỉ gọi qua interface này.
 * Thêm kênh mới (LinkedIn, kịch bản TikTok…) = thêm 1 file trong platforms/ export default một PlatformStrategy.
 */
export interface PlatformStrategy {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly order: number;
  readonly structure: {
    /** false = không có H2/H3 khi xuất bản (Facebook, Zalo): tiêu đề mục thành dòng in đậm / IN HOA */
    headings: boolean;
    maxSections: number;
    sapoLabel: string;
    sapoMax?: number;
    /** Giới hạn độ dài toàn bài khi xuất bản (VD Google Maps) */
    totalMax?: number;
  };
  /** Schema form động ở Bước 1 */
  readonly fields: readonly FieldDef[];
  defaults(company: StCompany): StSettings;
  /** Lỗi chặn chuyển bước (trường bắt buộc…) */
  validate(s: StSettings): string[];
  /** Prompt sinh dàn ý (Bước 2) và nội dung từng mục (Bước 3) */
  outlinePrompt(a: StArticle, company: StCompany): string;
  sectionPrompt(a: StArticle, sectionId: string, company: StCompany): string;
  /** Xuất bản: HTML cho Website, chữ thuần cho mạng xã hội / Maps */
  render(a: StArticle, company: StCompany): RenderedPost;
  readonly seoRules: readonly SeoRule[];
  readonly image: { aspect: 'landscape' | 'square' | 'portrait'; hint: string };
}

export interface RenderedPost { format: 'html' | 'text'; body: string; meta?: { title?: string; description?: string } }

export type FieldKind = 'text' | 'textarea' | 'select' | 'tags' | 'counter' | 'toggle' | 'date' | 'nap';

export interface FieldDef {
  readonly key: string;
  readonly label: string;
  readonly kind: FieldKind;
  readonly required?: boolean;
  readonly placeholder?: string;
  readonly help?: string;
  readonly maxLength?: number;
  readonly options?: readonly { value: string; label: string; hint?: string }[];
  /** Sinh gợi ý tự động (meta title, meta description…) từ bài viết + cài đặt hiện tại */
  readonly suggest?: (a: StArticle, s: StSettings) => string;
  /** Hiện trường khi điều kiện đúng (VD ngày sự kiện chỉ khi loại bài Maps = Sự kiện) */
  readonly showIf?: (s: StSettings) => boolean;
  /** Chiếm cả hàng trong lưới 2 cột */
  readonly wide?: boolean;
}

export interface SeoInput { article: StArticle; plain: string; words: number; headings: string[]; images: number; company: StCompany; /** v38: ảnh trong tài liệu (alt, chú thích) */ imgs: { alt: string; caption: string }[] }

export interface SeoRule {
  readonly id: string;
  readonly label: string;
  readonly weight: number;
  check(x: SeoInput): { status: 'pass' | 'warn' | 'fail'; detail: string };
}

// ---- studio/seo/score.ts ----

export interface SeoItem { id: string; label: string; status: 'pass' | 'warn' | 'fail'; detail: string; weight: number }

export interface SeoReport { score: number; words: number; images: number; chars: number; items: SeoItem[] }

// ---- studio/lib/api.ts ----
/**
 * Cổng gọi AI của Studio. Studio không biết xác thực, tenant hay nhà cung cấp:
 * app truyền vào một StudioApi (dùng apiPost hiện có kèm JWT Supabase). Test thì truyền bản giả.
 */
export interface ImageRequest {
  prompt: string;
  aspect: 'landscape' | 'square' | 'portrait';
  /** Ảnh tham chiếu dạng data URL (JPEG đã thu nhỏ) */
  reference?: string;
  /** 0 = bám sát ảnh gốc (giữ bố cục, sản phẩm) … 1 = chỉ lấy cảm hứng */
  strength: number;
  brandPalette: boolean;
  /** v56.0.1 'fast' = gpt-image-2.5-flare (mặc định) · 'detail' = gpt-image-2.5-sunburst (chi tiết cao, chỉnh sửa sâu) */
  mode?: 'fast' | 'detail';
}

export interface StudioApi {
  text(req: { system: string; prompt: string; maxTokens?: number; kind?: 'outline' | 'section'; article?: StArticle; sectionId?: string }): Promise<string>;
  image(req: ImageRequest): Promise<{ dataUrl: string; model: string }>;
}

// ---- studio/store/studio-store.ts ----

/**
 * Store duy nhất của Studio (Zustand).
 *  - Trạng thái chia nhỏ theo id mục: component chỉ đăng ký đúng lát cắt nó cần (selector) => gõ ở mục 3 không render lại mục 1.
 *  - Mọi thay đổi đi qua action, không sửa trực tiếp => dễ undo / autosave / đồng bộ Supabase.
 *  - Không biết kênh nào cụ thể: đổi kênh = lấy defaults() của Strategy, giữ nguyên nội dung đã viết.
 */
export interface StudioState {
  step: StStepId;
  article: StArticle;
  company: StCompany;
  activeSectionId: string | null;
  /** Thời điểm người dùng bấm mục ở cột dàn ý: scroll-spy tạm ngừng để không ghi đè lựa chọn trong lúc cuộn mượt */
  navAt: number;
  /** Mục đang chờ AI viết / tạo ảnh (hiện trạng thái trên từng thẻ) */
  busy: Record<string, 'text' | 'image' | undefined>;
  /** Cài đặt đã nhập của từng kênh: đổi qua kênh khác rồi quay lại không mất dữ liệu */
  stash: Record<string, StSettings>;
  history: StArticle[];

  setStep(s: StStepId): void;
  setPlatform(id: string): void;
  setSetting(key: string, v: StSettingValue): void;
  setTitle(t: string): void;
  setSapo(t: string): void;
  setOutline(sections: Pick<StSection, 'level' | 'title'>[]): void;
  addSection(after: string | null, level?: 2 | 3): void;
  removeSection(id: string): void;
  moveSection(id: string, toIndex: number): void;
  patchSection(id: string, p: Partial<Omit<StSection, 'id'>>): void;
  setImage(id: string, img: StImageAsset | undefined): void;
  /** v38: Workspace ghi tài liệu; sections suy ra từ doc để kênh xuất bản / chấm SEO dùng tiếp */
  setDoc(doc: JSONContent): void;
  setActive(id: string | null): void;
  focusSection(id: string): void;
  setBusy(id: string, kind: 'text' | 'image' | undefined): void;
  undo(): void;
}

export type StudioStore = ReturnType<typeof createStudioStore>;

export type StudioActions = Pick<StudioState, 'setStep' | 'setPlatform' | 'setSetting' | 'setTitle' | 'setSapo' | 'setOutline' | 'addSection' | 'removeSection' | 'moveSection' | 'patchSection' | 'setImage' | 'setDoc' | 'setActive' | 'focusSection' | 'setBusy' | 'undo'>;

// =====================================================================
//  CONTENT WORKSPACE v38 — trình soạn khối TipTap thay Bước 3 + 4 của Content Studio:
//  thanh công cụ nổi, ghost text (Tab để nhận), gõ "/" chèn khối, Zen Mode, sidebar dính 4 tab
//  (SEO · Tự nhiên · LSI · Lịch sử), Human Score, Humanize / Viết lại / Chèn LSI dạng so sánh, ảnh chuẩn SEO
// =====================================================================

/** Mốc lịch sử của một nội dung (bản ghi riêng, nhóm contentVersions) */
export type ContentVersionKind = 'AI_DRAFT' | 'HUMANIZE' | 'MANUAL' | 'REVIEW' | 'APPROVED' | 'RESTORE';

export type ContentVersion = { id: string; contentId: string; kind: ContentVersionKind; title: string; doc: JSONContent; seoScore: number; humanScore: number; by: string; at: number; note?: string };

/** Hạn mức AI theo người (bản ghi nguyên khối '$'/aiQuota; chỉ Giám đốc / quản trị ghi được, máy chủ đọc để chặn) */
export type AiQuotaCfg = { ghost: { enabled: boolean; dailyLimit: number; extraUsers: string[]; blockedUsers: string[] } };

export type WsTone = (typeof WS_TONES)[number]['value'];

export type WsImage = { src: string; alt: string; caption: string; fileName: string };

/** Các khối cấp 1 kèm tiêu đề mục chứa nó (Human Score, LSI, so sánh phiên bản) */
export type WsBlock = { id: string; type: string; text: string; heading: string };

// ---- workspace/human.ts: điểm tự nhiên (ước lượng biên tập, KHÔNG phải máy dò AI) ----

export type HumanBlock = { id: string; heading: string; score: number; words: number; reasons: string[] };

export type HumanReport = { score: number; weakPct: number; scored: number; blocks: HumanBlock[]; metrics: { label: string; value: number; hint: string }[] };

// ---- workspace/diff.ts: so sánh theo từ, kiểm số liệu / mã / từ khóa bị mất ----

export type WsDiffPart = { t: 'eq' | 'del' | 'ins'; s: string };

// ---- workspace/extensions.ts: TipTap (mã id khối, ghost text, tô đoạn, chỗ trống) ----

export type WsGhost = { text: string; pos: number } | null;

export type WsMarks = { weak: string[]; hit: string[] };

// ---- workspace/Workspace.tsx ----

export type WsProposal = {
  kind: 'HUMANIZE' | 'REWRITE' | 'LSI'; label: string; mode: 'inline' | 'block';
  from: number; to: number; original: string; text: string | null; busy: boolean; error?: string; lost: string[]; top: number;
};

export type WsSlash = { from: number; to: number; query: string; top: number; left: number; idx: number } | null;

export type WsImagePanel = { from: number; to: number; top: number; heading: string; context: string } | null;

export type WsSlashItem = { id: string; label: string; hint: string; keys: string; run: (e: Editor, r: { from: number; to: number }) => void };

// ---- workspace/variants.ts (v38.2): biến thể nội dung & hình ảnh bấm chọn, mẫu brief, bộ cài sẵn, AI gợi ý ----

/**
 * Mỗi nhóm biến thể = một hàng ô bấm chọn; mỗi lựa chọn là 1 câu chỉ dẫn ngắn cho AI.
 * Lưu trong settings của nhiệm vụ / bài viết với khóa `v_<nhóm>` (mảng id). Chưa chọn = dùng mặc định.
 */
export type VariantKind = 'text' | 'image';

export type VariantOption = {
  id: string; label: string; prompt: string; def?: boolean;
  /** Chỉ hiện ở các kênh này (website | facebook | zalo | google_maps) */
  channels?: string[];
  /** Độ dài mục tiêu (nhóm Độ dài) để chia số từ mỗi mục */
  words?: number;
  /** Mẫu brief: chọn dạng bài thì tích sẵn các nhóm khác */
  implies?: Record<string, string[]>;
  custom?: boolean;
};

export type VariantGroup = { id: string; kind: VariantKind; label: string; multi: boolean; options: VariantOption[]; channels?: string[]; hint?: string; /** Ẩn sau "+ Hiện cài đặt nâng cao" */ adv?: boolean };

/** Cấu hình biến thể của doanh nghiệp (hubCfg.content): ẩn / thêm lựa chọn, đổi mặc định, bộ cài sẵn */
export type ContentVariantCfg = { hidden: string[]; custom: (VariantOption & { group: string })[]; defaults: Record<string, string[]>; presets: { id: string; name: string; values: Record<string, string[]> }[] };

export type MenuOption = { id: string; label: string; hint?: string; img?: string };

// ---------- Mẫu nhanh (template) ----------

export type ContentTemplate = { id: string; name: string; desc: string; channels?: string[]; values: Record<string, string[]> };

// ---------- Image: tạo ảnh AI theo ảnh tham chiếu, đúng kích thước, chuẩn SEO; thư viện ảnh; thiết kế banner ----------

export type MktImage = { id: string; url: string; w: number; h: number; kb: number; fileName: string; alt: string; caption: string; title: string; keyword: string; prompt: string; size: string; refSku?: string; createdAt: number; by?: string };

// =====================================================================
//  COMMUNICATION & AI HUB (cột phải): Chat nội bộ theo ngữ cảnh + AI Copilot
//  AI Copilot = bộ phân tích thống kê chạy ngay trong app; v32: khi bật AI (Claude / OpenAI qua /api/ai) thì AI diễn giải trên số liệu đã tính.
// =====================================================================

export type AiItem = { title: string; detail?: string; tone?: 'red' | 'orange' | 'blue' | 'teal'; action?: { label: string; run: () => void } };

export type AiMsg = { id: string; role: 'user' | 'ai'; text: string; kpis?: { label: string; value: string; tone?: 'red' | 'teal' }[]; items?: AiItem[]; chips?: string[]; note?: string;
  /** v36: đang chờ AI (hiện dấu đang gõ) · câu trả lời "chưa hiểu" của bộ phân tích cục bộ · chữ do AI viết */
  pending?: boolean; fallback?: boolean; ai?: boolean;
  /** v65: thao tác ghi dữ liệu AI đề xuất, chờ người dùng bấm Xác nhận trên thẻ xem trước */
  confirm?: AiConfirm[] };

/** v65: một thao tác ghi chờ xác nhận (tool đầy đủ tên "<skill>__<tool>", đầu vào đã kiểm, bản xem trước do tool tính) */
export type AiConfirm = { tool: string; input: Record<string, unknown>; preview?: Record<string, unknown>; state: 'PENDING' | 'RUNNING' | 'DONE' | 'CANCELLED' | 'FAILED' };

/** Khóa luồng chat: kênh chung hoặc theo bản ghi */
export type Thread = { entity: CommentEntity; entityId: string; title: string; sub?: string; module: Module; token?: string };

export type FeedAuto = { id: string; at: number; icon: typeof Wallet; tone: Tone; text: ReactNode; open?: () => void };

// ---- v38.8: Bàn làm việc tối giản, bảng tin bố cục kiểu Facebook (ảnh dạng lưới, cảm xúc, gắn thẻ, địa điểm, chia sẻ kèm ảnh, lượt xem) ----

export type PostFeeling = { emoji: string; label: string; verb: 'feel' | 'act' };

export type ReactId = (typeof REACTS)[number]['id'];

// =====================================================================
//  BÀN LÀM VIỆC — SOCIAL INTRANET: thanh lệnh trợ lý số, widget Truyền thông đa kênh
//  (Fanpage / Zalo OA / YouTube) có Sao chép liên kết + Chia sẻ nhanh trên mỗi thẻ
// =====================================================================
export type SocialChannel = 'FACEBOOK' | 'ZALO' | 'YOUTUBE';

/** Bài / video Marketing thêm tay (ghim tài liệu bán hàng, hoặc khi chưa kết nối API) */
export type SocialPost = { id: string; channel: SocialChannel; title: string; url: string; thumb?: string; at: number; by?: string; pinned?: boolean };

export type SocialItem = { id: string; channel: SocialChannel; title: string; url: string; thumb?: string; at: number; manual?: SocialPost; pinned?: boolean };

export type SocialCfg = { title: string; facebookUrl: string; facebookPageId: string; zaloOaUrl: string; youtubeUrl: string; youtubeChannelId: string };

// =====================================================================
//  DANH BẠ — nhân sự nội bộ + người liên hệ của khách hàng
// =====================================================================
export type ContactPrefs = { fav: string[]; recent: string[]; labels: { id: string; name: string; ids: string[] }[] };

export type ContactItem = { key: string; kind: 'staff' | 'customer'; name: string; title: string; org: string; phone?: string; email?: string; extra?: string; user?: User; customer?: Customer; group: string };

export type LTypeDef = { type: LBlockType; label: string; def: LPos; desc: string; pages: LPage[]; tier: 'show' | 'data' | 'biz'; core?: boolean; data?: boolean };

export type LField = { id: string; label: string; unit: 'money' | 'count' };

export type SoColDef = { id: string; label: string; lock?: boolean; def?: boolean; g: 'Thông tin' | 'Tiến độ' | 'Tiền' | 'Khách hàng' | 'Người tạo' | 'Trường tùy chỉnh'; num?: boolean; sum?: boolean };

/** Ngữ cảnh chung của một trang dựng bằng khối: kỳ / phòng của Bộ lọc chung, tab đang mở, biến tự điền, hành động của nút */
export type LPageCtx = {
  live: boolean; page: LPage; period: DashPeriod; setPeriod: (p: DashPeriod) => void; dept: DeptCode | 'ALL'; setDept: (d: DeptCode | 'ALL') => void;
  tab: string; setTab: (t: string) => void; vars: Record<string, string>; act: (b: LBtn) => void; can: (b: LBtn) => boolean; off?: (b: LBtn) => boolean; menu?: ReactNode; openTargets: () => void;
  /** v57b dữ liệu gắn vào Khung linh hoạt / Khung tự do: 'customer.name', 'order.code', 'order.total', 'cf.<mã>' → chuỗi hiển thị */
  bind?: Record<string, string>;
};

// =====================================================================
//  TỔNG QUAN ĐIỀU HÀNH v37 — 4 tab Tổng Quan · Kinh doanh · Marketing · Tài chính, KPI so chỉ tiêu
//  Chỉ tiêu tháng: Giám đốc nhập cho phòng ban, Trưởng phòng nhập cho nhân viên phòng mình (kiểm cả RLS máy chủ).
// =====================================================================

/** Chỉ tiêu tháng. id = `DEPT:<mã phòng>:<YYYY-MM>` | `USER:<id nhân viên>:<YYYY-MM>` | `CFG:company:*` (máy chủ kiểm quyền theo id) */
export type KpiTarget = { id: string; scope: 'DEPT' | 'USER' | 'CFG'; refId: string; month: string; revenue: number; leads?: number; deals?: number; by?: string; at?: number;
  /** Chỉ bản CFG: ngưỡng đánh giá */
  cfg?: KpiCfg };

export type KpiCfg = { winRatePct: number; cycleDays: number; coverage: number; cplMax: number };

export type DashPeriod = 'WEEK' | 'MONTH' | 'QUARTER' | 'YEAR';

export type DashRange = { from: number; to: number; prevFrom: number; prevTo: number; label: string; tag: string; prevTag: string; elapsed: number; daysLeft: number;
  /** Phần của từng tháng nằm trong kỳ (tuần cắt ngang tháng thì chia theo ngày) */
  months: { key: string; share: number }[] };

/** Phạm vi số liệu: cả công ty, một phòng, hoặc một nhân viên (Sales xem của mình) */
export type DashScope = { dept: DeptCode | 'ALL'; userId?: string };

export type DashData = ReturnType<typeof useDashData>;

export type KpiStatus = { label: string; tone: 'teal' | 'orange' | 'red' | 'muted' };

export type DashTab = 'all' | 'sales' | 'mkt' | 'fin' | 'mfg';

// =====================================================================
//  PHÂN HỆ 4: KHÁCH HÀNG 360 & LIÊN KẾT MDF
// =====================================================================

export type CustomerForm = Omit<Customer, 'id' | 'code'>;
export type CustomerFormOpts = { prefill?: Partial<CustomerForm>; onSaved?: (c: Customer) => void; /** v61: mở từ form tạo đơn (tiêu đề "Thêm nhanh khách hàng") */ quick?: boolean };

export type RevenueBand = 'ALL' | 'GT1B' | '500M_1B' | '200M_500M' | 'LT200M';

// =====================================================================
//  PHÂN HỆ 5: DỰ ÁN & BÁO GIÁ BOQ
// =====================================================================

export type Stage = 'ACCEPTED' | 'QUOTED' | 'WON' | 'LOST';

// =====================================================================
//  ĐỀ XUẤT CHƯƠNG TRÌNH MDF (Pre-Approval) — kiểm tra 4 lớp hạn mức
// =====================================================================

export type ProgramForm = { title: string; type: ProgramType; customerId: string; dept: DeptCode; requested: number; sharePct: number; start: string; end: string; expectedLeads: number };

/** Mức tồn: dưới Min (đỏ), sắp chạm Min ≤ Min × 1,2 (vàng), trong định mức (xanh), vượt Max (cam) */
export type StockLevel = 'OUT' | 'LOW' | 'NEAR' | 'OK' | 'HIGH';

export type ImportRow = { line: number; sku: string; data: Partial<SkuItem>; wh?: string; open: number; errors: string[]; warn: string[]; exists: boolean; extra?: boolean };

/** Bộ lọc sản phẩm: lọc nhanh trên thanh + “Bộ lọc khác” + bộ lọc đã lưu */
export type SkuFilter = { q: string; brand: string; cat: string; level: '' | StockLevel; wh: string; supplier: string; origin: string; unit: string; priceMin: number; priceMax: number; leadMax: number; hasDocs: boolean; hasImage: boolean; onOrder: boolean };

/** v67: 'conv' = Chuyển đổi / Tách–ghép */
export type WhTab = 'stock' | 'in' | 'out' | 'transfer' | 'count' | 'card' | 'xnt' | 'list' | 'conv';

export type DocContext = { company: CompanyInfo; quoteCode: string; contractCode: string; projectName?: string; projectCode?: string; salesName: string; salesPhone: string; salesEmail?: string; revision?: number; skus?: SkuItem[] };

export type ComposerMode = 'QUOTE' | 'CONTRACT';

/** Khung chung Split-View cố định: trái 38% form tối giản, phải 62% bản A4 xem trước theo thời gian thực;
 *  thanh nút hành động cố định dưới đáy. Hai cột cuộn độc lập, không cuộn dài cả trang. */
export type ComposerStep = { label: string; done: boolean; target?: string; onClick?: () => void };

export type PreviewAct = { onClick: () => void; disabled?: boolean; title?: string };

export type BarAct = { onClick: () => void; disabled?: boolean; title?: string; label?: string };

// =====================================================================
//  BÁO GIÁ THÔNG MINH (SMART QUOTE): bảng tính như Excel, dán bảng từ Excel / Word,
//  gõ tên hàng tự do (không cần danh mục trước), tự học "danh mục nháp" kèm giá bán gần nhất,
//  AI bóc tách ảnh chụp / PDF danh sách vật tư thành dòng báo giá
// =====================================================================

/** Vật tư chưa có trong danh mục chính thức: tự ghi khi tạo báo giá có dòng gõ tự do */
export type DraftProduct = {
  id: string; name: string; key: string; unit: string;
  lastPrice: number; lastDiscountPct?: number; lastAt: number; lastBy?: string; lastQuote?: string; lastCustomer?: string;
  uses: number; history?: { price: number; at: number; quote?: string; customer?: string }[];
  /** Đã chuyển thành mã hàng chính thức */
  promotedSku?: string;
};

export type PasteRow = { name: string; unit: string; qty: number; price?: number };

export type SmartSuggest = { kind: 'SKU' | 'DRAFT'; key: string; name: string; unit: string; price: number; discountPct?: number; sku?: string; sub: string };

/** Giá bán gần nhất của một mã hàng (báo giá mới nhất có mã đó) */
/** v45: giá đã bán gần nhất của một mặt hàng (theo mã, hoặc theo tên khi là hàng nháp): cho chính khách này và cho bất kỳ khách nào */
export type PastSale = { listPrice: number; discountPct: number; net: number; at: number; code: string; customer: string };

export type SmartCatalog = { skus: SkuItem[]; drafts: DraftProduct[]; quotes: Quote[]; tier: PriceTier; /** v45: khách đang báo giá */ cust?: { id?: string; name: string } };

export type CheckItem = { tone: 'red' | 'orange' | 'teal'; title: string; detail: string; act?: ReactNode };

// =====================================================================
//  PHÂN HỆ: LẮP ĐẶT, NGHIỆM THU, BÀN GIAO & THU TIỀN
// =====================================================================

/** Trạng thái hiển thị của 1 lịch lắp đặt (kết hợp tiền thu của đơn) */
export type InstallView = 'WAIT' | 'SCHEDULED' | 'IN_PROGRESS' | 'WAIT_PAYMENT' | 'DONE';

export type InstallRow = { key: string; view: InstallView; job?: Job; ij?: InstallJob; wo?: WorkOrder; time: string };

// ---------------- Danh sách đơn hàng công trình ----------------

export type JobFilter = 'ACTIVE' | JobStage | 'ALL';

// =====================================================================
//  PHÂN HỆ: NHẬP XUẤT TỒN (kho vật tư xưởng)
//  Phiếu nhập (NCC) / xuất (cho lệnh sản xuất, đơn hàng) / kiểm kê; tồn theo giá bình quân
// =====================================================================

export type VoucherLine = { key: string; itemId: string; qty: number; unitCost: number; actual?: number };

/** Ô chọn có danh sách gợi ý; đã chọn thì hiện dạng thẻ (tên · thông tin phụ) */
export type PickItem = { id: string; name: string; sub?: string };

// =====================================================================
//  CÔNG NỢ & TUỔI NỢ KHÁCH HÀNG (AR Aging) — dùng chung 2 mô hình
//  Xưởng: theo đợt thanh toán đã đến mốc của từng đơn (cọc, giao hàng, nghiệm thu)
//  Thương mại: theo đơn hàng đã duyệt chưa thanh toán đủ, hạn = ngày đơn + số ngày công nợ
// =====================================================================

export type ArItem = { key: string; customerId: string; customer: string; phone?: string; docCode: string; docLabel: string; docDate: string; dueDate: string; amount: number; paid: number; outstanding: number; jobId?: string };

export type ArBucketDef = { id: string; label: string; short: string; color: string; tone: Tone; max: number };

// =====================================================================
//  QUYẾT TOÁN HOA HỒNG (ALUX): chỉ tính khi kế toán đã xác nhận thu đủ 100% đơn hàng
//  Sales / kỹ thuật phụ trách: % giá trị trước VAT; đội lắp (đội trưởng + thành viên): % chia đều
// =====================================================================

export type CommissionRow = {
  j: Job; base: number; confirmed: number; pctPaid: number; status: 'PAID' | 'READY' | 'WAIT';
  lines: { userId: string; role: 'SALES' | 'INSTALL'; amount: number }[]; total: number; fullAt?: number;
};

// =====================================================================
//  TRUNG TÂM PHÊ DUYỆT & CÔNG VIỆC
//  Gom mọi yêu cầu duyệt: giá báo giá / hợp đồng, công tác & giải trình công,
//  chi & claim quỹ MDF, phân lead; duyệt nhanh ngay trên thẻ, đếm ngược SLA
// =====================================================================

export type HubGroup = 'PRICE' | 'WORK' | 'MDF' | 'LEAD' | 'CASH' | 'STOCK' | 'MKT' | 'OPS' | 'REQ';

export type HubItem = {
  key: string; kind: ApprovalKind; refId: string; title: string; sub: string; reason?: string;
  requesterId?: string; deptCode?: DeptCode; requestedAt: number; slaMin: number; amount?: number; flagged?: string;
  approveLabel?: string; nextStep?: string;
  approve?: () => void; reject?: (note: string) => void; needInfo?: (note: string) => void; view?: () => void;
  /** Thao tác riêng thay cho nút duyệt (vd. chọn Sales khi chỉ định lead) */
  custom?: ReactNode;
  /** Chọn nhanh 1 người / phương án ngay trong bảng (menu gọn thay cho ô chọn) */
  pick?: { label: string; options: { id: string; label: string }[]; onPick: (id: string) => void };
};

export type MineItem = { key: string; kind: ApprovalKind; title: string; sub: string; status: 'PENDING' | ApprovalDecision; requestedAt: number; slaMin: number; deciderId?: string; note?: string; view?: () => void };

export type InvoiceDraft = { serial: string; number: string; date: string; supplierTax: string; amount: number; claimed: number };

// =====================================================================
//  PHÂN HỆ 6: BÁO CÁO & PHÂN TÍCH ROI
// =====================================================================

export type ReportView = 'mfg' | 'trade' | 'aging' | 'commission' | 'mdf';

// =====================================================================
// BÁN HÀNG: ĐƠN BÁN (v46) trực tiếp và đơn tự tạo khi chốt báo giá
// =====================================================================
export type SaleTab = 'ALL' | 'APPROVAL' | 'APPROVED' | 'WAIT' | 'UNPAID' | 'PAID' | 'DONE' | 'CANCELLED';

export type SalePer = 'D' | 'W' | 'M' | 'Q' | 'Y' | 'ALL' | 'C';

export type SaleFilter = { dateBy: 'date' | 'created'; code: string; origin: string; by: string; cust: string; wh: string; issue: 'ALL' | 'NONE' | 'PART' | 'FULL'; pay: SalePay | 'ALL'; paySt: 'ALL' | 'UNPAID' | 'PART' | 'PAID'; inv: 'ALL' | 'NO' | 'NONE' | 'WAIT' | 'DONE'; revOp: 'GT' | 'LT'; rev: number; ret: boolean; overdue: boolean };

/** v59: 'blocked' = đang vướng (vd. đơn bị không duyệt) */
export type SoStep = { label: string; at?: string; sub?: ReactNode; state: 'done' | 'now' | 'todo' | 'side' | 'blocked'; chip?: ReactNode };

export type SalePick = { kind: SaleLineKind; ref?: string; name: string; unit: string; price: number; sub: string; vat: number;
  /** v61 bảng chọn sản phẩm: ảnh, nhóm, hãng, tồn khả dụng, giá đã bán cho khách này */
  img?: string; group?: string; brand?: string; stock?: string; last?: boolean };

export type SettingsTab = 'sales' | 'coa' | 'overview' | 'ai' | 'zalo' | 'perms' | 'workflow' | 'hub' | 'platform' | 'company' | 'org' | 'fund' | 'mkt' | 'segments' | 'pricing' | 'accounting' | 'getfly' | 'email' | 'zns' | 'security' | 'warehouses' | 'resources';

// =====================================================================
//  3A PLATFORM CONSOLE — quản trị nền tảng: doanh nghiệp, cấp phép module, dữ liệu & nâng cấp an toàn
//  Chỉ tài khoản @3agroup.vn. Mỗi doanh nghiệp một khóa lưu riêng, thao tác trên bên này không chạm bên kia.
// =====================================================================

export type ConsoleTab = 'overview' | 'tenants' | 'modules' | 'users' | 'design' | 'uikit' | 'data' | 'admins';

export type LPtr = { preventDefault: () => void; stopPropagation: () => void; currentTarget: EventTarget; pointerId: number; clientX: number; clientY: number };

export type LDrop = { preventDefault: () => void; clientX: number; clientY: number };

// =====================================================================
//  PHÂN QUYỀN CHI TIẾT (v34): vai trò × phân hệ × thao tác, phạm vi dữ liệu, ngoại lệ từng tài khoản
// =====================================================================
export type DataScope = 'ALL' | 'DEPT' | 'OWN' | 'WON';

export type UserPerm = { scope?: DataScope; modules?: Partial<Record<Module, boolean>>; actions?: Partial<Record<Action, boolean>> };

// =====================================================================
// PHÂN QUYỀN CHI TIẾT (tiếp)
// =====================================================================

export type PTask = 'access' | 'create' | 'edit' | 'delete' | 'approve' | 'pay' | 'viewAll';

export type PCell = 'MOD' | Action[];

export type PFeat = { id: string; label: string; mod: Module; sub?: boolean; hint?: string; cells: Partial<Record<PTask, PCell>> };

export type PCtx = { role: Role; uid?: string };

// =====================================================================
//  GETFLY: TAB CÀI ĐẶT "CẤU HÌNH GETFLY API"
//  Bản demo mô phỏng phản hồi Getfly. Khi nối backend, thay các hàm dưới bằng:
//   Lưu -> saveGetflySettings | Kiểm tra -> testGetflyConnection | Đồng bộ -> syncAllRevenueFromGetfly
// =====================================================================

export type HookEvent = 'order.created' | 'order.approved' | 'order.updated';

// =====================================================================
//  EMAIL BÁO CÁO THÁNG — HTML dạng bảng, style inline (tương thích Gmail / Outlook)
// =====================================================================

export type ReportData = {
  monthLabel: string;
  vendor: string;
  leads30: number;
  slaRate: string;
  slaDetail: string;
  won: number;
  lost: number;
  winRate: string;
  topLost: string;
  gfMonth: number;
  gfYtd: number;
  mdfSpentPct: number;
  mdfCommitPct: number;
  mdfSpent: number;
  mdfTotal: number;
  quoteOverdue: number;
  claimsBlocked: number;
  claimsPending: number;
};

/** Trạng thái hoạt động: online (< 3 phút), away (< 20 phút), offline. Bản thân luôn online */
export type Presence = 'online' | 'away' | 'offline';

/** Giai đoạn đơn hàng (quy trình rút gọn): suy ra từ báo giá, cọc, lệnh sản xuất, lắp đặt, tiền đã thu */
export type JobStage = 'SURVEY' | 'QUOTED' | 'PRODUCTION' | 'INSTALL' | 'WAIT_PAYMENT' | 'DONE' | 'LOST';

/** Dòng sổ quỹ: phiếu thu / chi tự lập + tiền thu khách hàng đã được kế toán xác nhận */
export type CashLine = { id: string; code: string; date: string; account: CashAccount; kind: 'IN' | 'OUT'; category: string; amount: number; partner?: string; jobId?: string; note?: string; ref?: string; auto?: boolean; source?: CashSource; entryId?: string };

/** Hồ sơ doanh nghiệp trên nền tảng: gói bản quyền, hợp đồng, trạng thái, module được cấp phép */
export type TenantPlan = 'STARTER' | 'BUSINESS' | 'ENTERPRISE';

export type TenantReg = {
  id: string; plan: TenantPlan; seats: number; contractStart: string; contractEnd: string; status: 'ACTIVE' | 'SUSPENDED';
  /** Module được cấp phép theo hợp đồng; tắt là menu bên doanh nghiệp tự ẩn */
  modules: Partial<Record<Module, boolean>>;
  /** Tính năng tích hợp ngoài module */
  features: { getfly: boolean; zns: boolean; smtp: boolean };
  lastBackupAt?: number; lastMigrationAt?: number; note?: string;
  /** v39: hồ sơ nhận diện doanh nghiệp (tên, mã đường dẫn, tên miền, loại hình, màu, logo) — danh mục doanh nghiệp không ghi cứng trong code */
  org?: Org;
  /** v56 mã ngành (bộ mẫu ngành, từ điển thuật ngữ); chưa đặt thì theo mô hình: Xưởng = mfg_install, còn lại = trade */
  industry?: IndustryCode;
  /** v56 lần áp dụng bộ mẫu ngành gần nhất */
  industryApplied?: { code: IndustryCode; at: number; by: string; fields: number; layouts: number };
  /** v69 Chế độ thử nghiệm (bản Test): chỉ 3A bật / tắt trong Console. Bật: Giám đốc / quản trị doanh nghiệp Sửa / Xóa tự do
   *  chứng từ ở mọi trạng thái (máy chủ: supabase-v69.sql bỏ qua trigger bảo vệ nghiệp vụ cho đúng các tài khoản đó) */
  testMode?: boolean;
  testModeAt?: number;
  testModeBy?: string;
};

export type PlatformLog = { id: string; at: number; by: string; tenant?: string; action: string; detail: string };

export type StoredData = { v: number; savedAt: number; data: Record<string, unknown> };

export type AnyRec = Record<string, any>;

export type EncryptedBackup = { format: 'vassh-backup'; v: number; enc: 'AES-GCM'; kdf: 'PBKDF2-SHA256'; iter: number; salt: string; iv: string; data: string; exportedAt: number };

export type OrgChoices = { ids: string[]; platform: boolean; email: string; note?: string };

export type CloudSession = { access_token: string; refresh_token: string; expires_at: number; user: { id: string; email: string } };

export type CloudRow = { tenant_id: string; coll: string; id: string; data: unknown; rank: number; deleted: boolean; seq?: number };

export type CloudAccess = { tenant_id: string; is_admin: boolean; platform: boolean };

export type SyncState = 'idle' | 'syncing' | 'error' | 'offline';

export type SyncInfo = { state: SyncState; pending: number; lastOk: number | null; error?: string };

export type RemoteChange = { coll: string; id: string; value?: unknown; rank: number; deleted: boolean; prevBase?: string };

export type RemoteBatch = { keyed: Record<string, RemoteChange[]>; whole: Record<string, { value: unknown; prevBase?: string }> };

