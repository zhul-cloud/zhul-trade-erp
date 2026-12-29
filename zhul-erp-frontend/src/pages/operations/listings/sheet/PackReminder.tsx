import { Alert, App, Button } from 'antd';
import React, { useCallback, useEffect, useState } from 'react';
import { usePermission } from '@/utils/permission';
import { PERM_EDIT } from '../service';
import { readBizError, type Sheet, type SheetPack, sheetApi } from './service';

const text = (p: SheetPack) =>
  `${p.weightKg} kg，${p.lengthCm} × ${p.widthCm} × ${p.heightCm} cm`;

/** 按估算包装发布、后来仓库有了实测数据：提醒到平台上改，改完点「已更新」 */
const PackReminder: React.FC<{ taskId: number }> = ({ taskId }) => {
  const { message } = App.useApp();
  const { hasPerm } = usePermission();
  const [sheet, setSheet] = useState<Sheet>();
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    // 只是提醒，取不到时不打扰
    sheetApi
      .view(taskId)
      .then(setSheet)
      .catch(() => setSheet(undefined));
  }, [taskId]);
  useEffect(load, [load]);
  if (!sheet?.publishedPack || !sheet.measuredPack) return null;
  return (
    <Alert
      type="warning"
      showIcon
      title="发布时用的是估算包装，现在有实测数据，请到平台上更新"
      description={`发布时 ${text(sheet.publishedPack)}；实测 ${text(sheet.measuredPack)}`}
      action={
        hasPerm(PERM_EDIT) && (
          <Button
            size="small"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await sheetApi.packageUpdated(taskId);
                message.success('已记录');
                load();
              } catch (e) {
                message.error(readBizError(e).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            已更新
          </Button>
        )
      }
    />
  );
};

export default PackReminder;
