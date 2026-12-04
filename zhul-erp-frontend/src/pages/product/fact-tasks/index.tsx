import React from 'react';
import { TaskList } from './TaskList';

/** 运营管理 → 资料任务：只管资料阶段（共享），只收资料包与商品资料文件（Markdown） */
const FactTasks: React.FC = () => <TaskList entry="facts" />;

export default FactTasks;
