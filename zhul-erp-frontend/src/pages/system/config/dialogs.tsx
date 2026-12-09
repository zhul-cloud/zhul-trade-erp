import {
  ModalForm,
  ProFormDependency,
  ProFormDigit,
  ProFormSelect,
  ProFormSwitch,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { App, Form, Upload } from 'antd';
import { TriangleAlert, UploadIcon } from 'lucide-react';
import React, { useState } from 'react';
import { useAppTheme } from '@/theme/AppTheme';
import { MONO_FONT } from '@/theme/fonts';
import { APPEARANCE_IMAGE_KEYS } from '@/utils/appearance';
import { CONFIG_KEY_MESSAGE, CONFIG_KEY_PATTERN } from './configKey';
import { GROUP_OPTIONS, groupLabel } from './groupLabel';
import type { ConfigItem, ConfigType } from './service';
import { createConfig, updateConfigValue, uploadConfigImage } from './service';
import { isImageConfig, needsRestart } from './settings';

const ImageUrlField: React.FC<{ name: string; allowEmpty?: boolean }> = ({
  name,
  allowEmpty,
}) => {
  const { palette: p } = useAppTheme();
  const { message } = App.useApp();
  const form = Form.useFormInstance();
  const value = Form.useWatch(name, form);
  const [uploading, setUploading] = useState(false);

  const handleUpload = async (file: File) => {
    setUploading(true);
    try {
      const url = await uploadConfigImage(file);
      if (url) {
        form.setFieldValue(name, url);
        form.validateFields([name]).catch(() => undefined);
        message.success('图片上传成功');
      } else {
        message.error('上传没有返回图片地址，请重新上传');
      }
    } catch {
      // 请求层已按后端原因提示（UI-139 C6）
    } finally {
      setUploading(false);
    }
    return false;
  };

  return (
    <>
      <ProFormText
        name={name}
        label="配置值"
        placeholder={
          allowEmpty
            ? '留空使用默认样式；或填写图片地址、点击右侧上传图片'
            : '以 http/https 开头或以 / 开头的相对路径，或点击右侧上传图片'
        }
        rules={[
          { required: !allowEmpty, message: '请输入配置值' },
          {
            pattern: /^(https?:\/\/|\/).*/,
            message: '请输入合法的 URL 地址',
          },
        ]}
        fieldProps={{
          addonAfter: (
            <Upload
              showUploadList={false}
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
              beforeUpload={handleUpload}
            >
              <span
                style={{
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <UploadIcon
                  size="1em"
                  className={uploading ? 'zhul-spin' : undefined}
                />
                上传图片
              </span>
            </Upload>
          ),
        }}
      />
      {value && (
        <div style={{ marginTop: -8, marginBottom: 16 }}>
          <img
            src={value}
            alt="预览"
            style={{
              maxHeight: 80,
              maxWidth: '100%',
              borderRadius: 6,
              border: `1px solid ${p.hairline}`,
              display: 'block',
            }}
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            onLoad={(e) => {
              e.currentTarget.style.display = 'block';
            }}
          />
        </div>
      )}
    </>
  );
};

/** 配置类型的中文名（ui-redesign S9：不把 STRING 等技术枚举展示给用户；类型是属性，不着色） */
const TYPE_LABEL: Record<ConfigType, string> = {
  STRING: '文本',
  INTEGER: '整数',
  BOOLEAN: '开关',
  JSON: 'JSON',
  URL: '链接',
};

const renderValueEditor = (
  type: ConfigType,
  name: string,
  isEncrypted?: boolean,
  isEdit?: boolean,
  allowEmpty?: boolean,
) => {
  switch (type) {
    case 'INTEGER':
      return (
        <ProFormDigit
          name={name}
          label="配置值"
          rules={[{ required: true, message: '请输入配置值' }]}
        />
      );
    case 'BOOLEAN':
      return <ProFormSwitch name={name} label="配置值" />;
    case 'JSON':
      return (
        <ProFormTextArea
          name={name}
          label="配置值"
          fieldProps={{ rows: 5, style: { fontFamily: MONO_FONT } }}
          rules={[
            { required: true, message: '请输入配置值' },
            {
              validator: (_: unknown, value: string) => {
                if (!value) return Promise.resolve();
                try {
                  JSON.parse(value);
                  return Promise.resolve();
                } catch {
                  return Promise.reject(new Error('JSON 格式不合法'));
                }
              },
            },
          ]}
        />
      );
    case 'URL':
      return <ImageUrlField key={name} name={name} allowEmpty={allowEmpty} />;
    default:
      if (isEncrypted) {
        return (
          <ProFormText.Password
            name={name}
            label="配置值"
            placeholder={isEdit ? '（已配置，修改请重新输入）' : '请输入配置值'}
            fieldProps={{ maxLength: 4096 }}
            rules={isEdit ? [] : [{ required: true, message: '请输入配置值' }]}
          />
        );
      }
      return (
        <ProFormTextArea
          name={name}
          label="配置值"
          fieldProps={{ rows: 3, maxLength: 4096, showCount: true }}
          rules={[{ required: true, message: '请输入配置值' }]}
        />
      );
  }
};

const InfoRow: React.FC<{ label: string; value: string; mono?: boolean }> = ({
  label,
  value,
  mono,
}) => {
  const { palette: p } = useAppTheme();
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 6,
      }}
    >
      <span style={{ fontSize: 12, color: p.mute }}>{label}</span>
      <span
        style={{
          fontSize: 13,
          fontWeight: 600,
          color: p.ink,
          fontFamily: mono ? MONO_FONT : undefined,
        }}
      >
        {value}
      </span>
    </div>
  );
};

/**
 * 弹窗里改值：JSON（报价策略分层毛利、现货优势品牌）和图片地址（Logo、登录页背景）放不进小浮层。
 * item 为空时关闭。
 */
export const ConfigEditDialog: React.FC<{
  item: ConfigItem | null;
  onClose: () => void;
  onSaved: () => void;
}> = ({ item, onClose, onSaved }) => {
  const { palette: p } = useAppTheme();
  const { message } = App.useApp();
  return (
    <ModalForm
      submitter={{ searchConfig: { submitText: '保存' } }}
      name="configEdit"
      title={
        item &&
        `${isImageConfig(item) ? (item.configValue ? '更换' : '设置') : '修改'}${item.configName}`
      }
      width={520}
      open={!!item}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      layout="vertical"
      onFinish={async (values) => {
        if (!item) return false;
        const raw = values.value;
        try {
          await updateConfigValue(item.id, raw == null ? '' : String(raw));
          message.success('保存成功');
          onClose();
          onSaved();
          return true;
        } catch {
          // 请求层已按后端原因提示，这里不再叠一条「xx失败」（UI-139 C6）
          return false;
        }
      }}
      // 加密项接口只给「****」，不预填，要改就重新输入
      initialValues={
        item && item.isEncrypted !== 1 ? { value: item.configValue } : {}
      }
      modalProps={{ destroyOnHidden: true, mask: { closable: false } }}
    >
      {item && (
        <>
          <div
            style={{
              background: p.inset,
              border: `1px solid ${p.hairline}`,
              borderRadius: 10,
              padding: 16,
              marginBottom: 24,
            }}
          >
            <InfoRow label="配置键" value={item.configKey} mono />
            <InfoRow
              label="类型"
              value={TYPE_LABEL[item.configType] ?? item.configType}
            />
            <InfoRow
              label="来源"
              value={item.isBuiltin === 1 ? '内置' : '自定义'}
            />
            {item.remark && (
              <div style={{ fontSize: 12, color: p.mute, marginTop: 8 }}>
                {item.remark}
              </div>
            )}
          </div>
          {renderValueEditor(
            item.configType,
            'value',
            item.isEncrypted === 1,
            true,
            APPEARANCE_IMAGE_KEYS.includes(item.configKey),
          )}
          {needsRestart(item.remark) && (
            <div
              style={{
                background: p.orangeSoft,
                borderRadius: 8,
                padding: '10px 12px',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginTop: 8,
              }}
            >
              <TriangleAlert size="1em" style={{ color: p.orange }} />
              <span style={{ color: p.orange, fontSize: 12 }}>
                该配置修改后需重启服务生效
              </span>
            </div>
          )}
        </>
      )}
    </ModalForm>
  );
};

/** 新增自定义配置（只有平台管理员能看到入口） */
export const CreateConfigDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}> = ({ open, onClose, onCreated }) => {
  const { message } = App.useApp();
  return (
    <ModalForm
      submitter={{ searchConfig: { submitText: '保存' } }}
      name="configCreate"
      title="新增自定义配置"
      width={520}
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
      layout="vertical"
      onFinish={async (values) => {
        const raw = values.configValue;
        const configValue =
          values.configType === 'BOOLEAN'
            ? String(!!raw)
            : raw == null
              ? ''
              : String(raw);
        try {
          await createConfig({
            configKey: values.configKey,
            configName: values.configName,
            configValue,
            configType: values.configType,
            configGroup: values.configGroup,
            isEncrypted: values.isEncrypted ? 1 : 0,
            remark: values.remark,
          });
          message.success('新增成功');
          onClose();
          onCreated();
          return true;
        } catch {
          // 请求层已按后端原因提示，这里不再叠一条「xx失败」（UI-139 C6）
          return false;
        }
      }}
      initialValues={{
        configType: 'STRING',
        configGroup: 'custom',
        isEncrypted: false,
      }}
      modalProps={{ destroyOnHidden: true, mask: { closable: false } }}
    >
      <ProFormText
        name="configKey"
        label="配置键"
        placeholder="点分多段命名，如 custom.order.auto-close"
        fieldProps={{ maxLength: 128 }}
        rules={[
          { required: true, message: '请输入配置键' },
          { pattern: CONFIG_KEY_PATTERN, message: CONFIG_KEY_MESSAGE },
          {
            validator: (_, value) =>
              value && String(value).startsWith('sys.')
                ? Promise.reject(
                    new Error('sys. 为系统保留前缀，自定义配置请使用其他前缀'),
                  )
                : Promise.resolve(),
          },
        ]}
      />
      <ProFormText
        name="configName"
        label="配置名称"
        placeholder="请输入配置名称"
        fieldProps={{ maxLength: 128 }}
        rules={[
          {
            required: true,
            min: 1,
            max: 128,
            message: '请输入1~128字符的配置名称',
          },
        ]}
      />
      <ProFormSelect
        name="configType"
        label="配置类型"
        rules={[{ required: true }]}
        options={(Object.keys(TYPE_LABEL) as ConfigType[]).map((t) => ({
          label: TYPE_LABEL[t],
          value: t,
        }))}
      />
      <ProFormDependency name={['configType', 'isEncrypted']}>
        {({ configType, isEncrypted }) =>
          renderValueEditor(
            configType ?? 'STRING',
            'configValue',
            isEncrypted,
            false,
          )
        }
      </ProFormDependency>
      <ProFormSelect
        name="configGroup"
        label="配置分组"
        rules={[{ required: true }]}
        options={GROUP_OPTIONS.map((g) => ({
          label: groupLabel(g),
          value: g,
        }))}
      />
      <ProFormSwitch name="isEncrypted" label="是否加密" />
      <ProFormTextArea
        name="remark"
        label="备注"
        placeholder="填写配置说明（选填，最长256字符）"
        fieldProps={{ rows: 3, maxLength: 256, showCount: true }}
      />
    </ModalForm>
  );
};
