/**
 *  AI大模型(多模型) - 飞书字段捷径插件（授权版）
 *
 * 1. 功能说明：
 *    1.1 接收飞书插件用户输入（任务描述、系统提示词、模型名称）
 *    1.2 使用飞书框架自动处理授权信息
 *    1.3 将请求转发到外部AI大模型服务API
 *    1.4 处理响应结果并返回给飞书插件
 *    1.5 支持后端统一状态码响应处理
 *
 * 2. 项目信息：
 *    2.1 作者：yi
 *    2.2 版本：v1.0.0
 *    2.3 更新时间：2025.9.29
 *    
 * 3. 技术特性：
 *    3.1 飞书框架自动授权处理，无需手动获取API密钥
 *    3.2 支持多种AI模型调用
 *    3.3 后端统一状态码响应处理
 *    3.4 完整的错误处理和日志记录
 */

// ==================== 1. 模块引入区域 ====================

// 1.1 引入飞书插件开发SDK
const {
    basekit,           // 📝 基础工具包
    FieldComponent,    // 🔧 字段组件类型
    FieldType,         // 📊 字段数据类型
    FieldCode,         // 🛡️ 返回状态码
    AuthorizationType,  // 🔐 授权类型
    field              // 🌍 国际化支持
} = require('@lark-opdev/block-basekit-server-api');

// 1.2 获取国际化翻译函数
const { t } = field;

// 1.2 白名单配置
basekit.addDomainList([
    'base-api.aimaxhug.com',
]);

// ==================== 2. 常量配置区域 ====================

// 2.1 外部AI大模型API地址
const AI_SERVICE_URL = 'https://base-api.aimaxhug.com/api/v1/chat';// 生产环境


// 2.2 请求头配置
const REQUEST_HEADERS = {
    'Content-Type': 'application/json',
    'User-Agent': 'Feishu-Field-Kit/1.0',
    'x-feishu-plugin': 'true'  //飞书插件标识
};

// ==================== 3. 工具函数区域 ====================

/**
 * 3.1 参数验证函数
 * @param {Object} params - 用户输入参数
 * @returns {Object} 验证结果 {isValid: boolean, errorMessage: string}
 */
function validateParams(params) {
    const { model, message, messages, system_prompt } = params;

    // 验证对话内容 - 至少需要提供message或messages中的一个
    const hasMessage = message && message.trim();
    const hasMessages = Array.isArray(messages) && messages.length > 0;

    if (!hasMessage && !hasMessages) {
        return {
            isValid: false,
            errorMessage: '请输入对话内容',
            errorDetail: '参数验证失败：缺少对话内容（message或messages）'
        };
    }

    // 验证message参数长度（如果提供）
    if (message && typeof message === 'string' && message.length > 10000) {
        return {
            isValid: false,
            errorMessage: '用户提示词过长',
            errorDetail: '参数验证失败：message长度不能超过10000字符'
        };
    }

    // 验证system_prompt参数（如果提供）
    if (system_prompt !== undefined && system_prompt !== null && system_prompt !== '') {
        // 数据类型校验
        if (typeof system_prompt !== 'string') {
            return {
                isValid: false,
                errorMessage: '系统提示词格式错误',
                errorDetail: '参数验证失败：system_prompt必须是字符串类型'
            };
        }

        // 长度限制校验
        if (system_prompt.length > 5000) {
            return {
                isValid: false,
                errorMessage: '系统提示词过长',
                errorDetail: '参数验证失败：system_prompt长度不能超过5000字符'
            };
        }

        // 特殊字符过滤（防止注入攻击）
        const dangerousPatterns = [
            /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
            /javascript:/gi,
            /on\w+\s*=/gi,
            /eval\s*\(/gi,
            /expression\s*\(/gi
        ];

        for (const pattern of dangerousPatterns) {
            if (pattern.test(system_prompt)) {
                return {
                    isValid: false,
                    errorMessage: '系统提示词包含不安全内容',
                    errorDetail: '参数验证失败：system_prompt包含潜在的安全风险字符'
                };
            }
        }
    }

    // 验证model参数（如果提供）
    if (model !== undefined && model !== null && model !== '') {
        // 数据类型校验
        if (typeof model !== 'string') {
            return {
                isValid: false,
                errorMessage: '模型名称格式错误',
                errorDetail: '参数验证失败：model必须是字符串类型'
            };
        }

        // 处理model参数：去除首尾空格
        const trimmedModel = model.trim();
        
        // 如果trim后为空，视为未提供model
        if (!trimmedModel) {
            return { isValid: true };
        }

        // 长度限制校验
        if (trimmedModel.length > 100) {
            return {
                isValid: false,
                errorMessage: '模型名称过长',
                errorDetail: '参数验证失败：model长度不能超过100字符'
            };
        }
    }
    return { isValid: true };
}

/**
 * 3.2 构建API请求体
 * @param {Object} params - 用户输入参数
 * @returns {Object} 标准化的API请求体
 */
function buildRequestBody(params) {
    const { model, message, system_prompt } = params;

    // 处理模型参数：有输入就传递，没有就不传递该字段
    const processedModel = model && model.trim() ? model.trim() : null;

    // 处理系统提示词参数：有输入就传递，没有就不传递该字段
    const processedSystemPrompt = system_prompt && system_prompt.trim() ? system_prompt.trim() : null;

    // 处理用户消息：必须提供message参数
    const processedMessage = message && message.trim() ? message.trim() : '';

    // 构建简化的请求体
    const requestBody = {};
    
    // 只有当model有值时才添加到请求体中
    if (processedModel) {
        requestBody.model = processedModel;
    }
    
    // 只有当system_prompt有值时才添加到请求体中
    if (processedSystemPrompt) {
        requestBody.system_prompt = processedSystemPrompt;
    }

    // 添加用户消息（必需字段）
    requestBody.message = processedMessage;

    return requestBody;
}

/**
 * 3.3 创建错误响应
 * @param {string} errorMessage - 错误消息
 * @returns {Object} 标准化错误响应
 */
function createErrorResponse(errorMessage) {
    return {
        code: FieldCode.Error,
        data: `❌ 错误：${errorMessage}`
    };
}

/**
 * 3.5 安全提取响应数据
 * @param {Object} result - API响应结果
 * @returns {Object} 提取的数据对象
 */
function extractResponseData(result) {
    // 提取AI大模型回复内容
    const aiContent = (result && typeof result === 'object' && 'data' in result &&
        result.data && typeof result.data === 'object' && 'output_result' in result.data &&
        typeof result.data.output_result === 'string')
        ? result.data.output_result
        : '无回复内容';

    return {
        aiContent,
    };
}

// ==================== 4. 飞书插件配置区域 ====================
// 添加字段捷径配置
basekit.addField({
    // ==================== 4.2 授权配置 ====================
    // 授权配置
    authorizations: [
        {
            id: 'aimaxhug_auth',
            platform: 'aimaxhug',
            type: AuthorizationType.HeaderBearerToken,
            required: true,
            instructionsUrl: 'https://aimaxhug.com/',
            label: 'AimaxHug API密钥 - 请输入sk-开头的API密钥',
            tooltips: [{
                type: 'link',
                text: '如何获取 API 密钥',
                link: 'https://zhikemax.feishu.cn/wiki/L26mwubn8i5c65kYgSocKVNenpd',
            }], //增加提示信息
            icon: {
                light: 'https://lf3-static.bytednsdoc.com/obj/eden-cn/eqgeh7upeubqnulog/chatbot.svg',
                dark: 'https://lf3-static.bytednsdoc.com/obj/eden-cn/eqgeh7upeubqnulog/chatbot.svg'
            }
        }
    ],
    // 自动更新配置
    options: {
        disableAutoUpdate: true, // false=开启自动更新，true=关闭自动更新
    },

        i18n: {
        messages: {
            /**
             * 4.4.1 中文语言包 (zh-CN)
             * 简体中文资源，针对中国大陆用户优化
             */
            'zh-CN': {
                // 表单字段标签
                'task_description': '任务描述',
                'model_name': '模型名称（可填）',
                
                // 表单字段占位符
                'task_placeholder': '请输入你希望AI完成的任务',
                'model_placeholder': '选择AI模型（默认：doubao-1-5-pro-256k-250115）',
                
                // 表单字段提示信息
                'task_tooltip': '例：小红书风格文案，视频解说文案，产品卖点文案',
                'model_tooltip': '登录aimaxhug.com 查看支持的模型名称',
                'system_prompt_label': '系统提示词（可选）',
                'system_prompt_placeholder': '用于设定角色和行为规范',
                'system_prompt_tooltip': '设定"角色"或"说话风格",不填则默认无特殊风格',
                
                // 链接文本
                'model_list_link_text': '查看支持的模型列表'
            },
            /**
             * 4.4.2 英文语言包 (en-US)
             * 英语资源，针对国际用户和英文界面需求
             */
            'en-US': {
                // Form field labels
                'task_description': 'Task Description',
                'model_name': 'Model Name (Optional)',
                
                // Form field placeholders
                'task_placeholder': 'Please enter the task you want AI to complete',
                'model_placeholder': 'Select AI model (auto-match by default)',
                
                // Form field tooltips
                'task_tooltip': 'Examples: Xiaohongshu style copywriting, video commentary copywriting, product selling point copywriting',
                'model_tooltip': 'Visit aimaxhug.com to view supported model names',
                'system_prompt_label': 'System Prompt (Optional)',
                'system_prompt_placeholder': 'Used to set role and behavior specifications',
                'system_prompt_tooltip': 'Set "role" or "speaking style", leave blank for default style',
                
                // Link text
                'model_list_link_text': 'View Supported Model List'
            },
            /**
             * 4.4.3 日文语言包 (ja-JP)
             * 日语资源，针对日本用户和日文界面需求
             */
            'ja-JP': {
                // フォームフィールドラベル
                'task_description': 'タスク説明',
                'model_name': 'モデル名（オプション）',
                
                // フォームフィールドプレースホルダー
                'task_placeholder': 'AIに完了させたいタスクを入力してください',
                'model_placeholder': 'AIモデルを選択（デフォルトで自動マッチ）',
                
                // フォームフィールドツールチップ
                'task_tooltip': '例：小紅書スタイルのコピーライティング、動画解説コピーライティング、商品セールスポイントコピーライティング',
                'model_tooltip': 'aimaxhug.comにアクセスしてサポートされているモデル名を確認',
                'system_prompt_label': 'システムプロンプト（オプション）',
                'system_prompt_placeholder': '役割と行動仕様の設定に使用',
                'system_prompt_tooltip': '「役割」や「話し方のスタイル」を設定、空白の場合はデフォルトスタイル',
                
                // リンクテキスト
                'model_list_link_text': 'サポートされているモデルリストを表示'
            }
        }
    },

    // ==================== 4.3 用户输入表单配置 ====================
    formItems: [
        {
            // 文本内容输入字段
            key: 'message',
            label: t('task_description'),
            component: FieldComponent.Input,
            props: {
                placeholder: t('task_placeholder'),
                multiline: true
            },
            validator: { required: true },
            tooltips: [
                {
                    type: 'text',
                    content: t('task_tooltip')
                }
            ]
        },
        {
            // 系统提示词输入字段
            key: 'system_prompt',
            label: t('system_prompt_label'),
            component: FieldComponent.Input,
            props: {
                placeholder: t('system_prompt_placeholder'),
                multiline: true,
                rows: 3
            },
            validator: { required: false },
            tooltips: [
                {
                    type: 'text',
                    content: t('system_prompt_tooltip')
                }
            ]
        },
        {
            // 模型名称输入字段
            key: 'model',
            label: t('model_name'),
            component: FieldComponent.Input,
            props: {
                placeholder: t('model_placeholder'),
                multiline: false,
            },
            validator: { required: false },
            tooltips: [
                {
                    type: 'text',
                    content: t('model_tooltip')
                },
                {
                    type: 'link',
                    text: t('model_list_link_text'),
                    link: 'https://aimaxhug.com/'
                }
            ]
        },
    ],
    // ==================== 4.4 返回结果配置 ====================
    resultType: {
        type: FieldType.Text,  // 文本类型，直接返回AI大模型回答内容
    },
    // ==================== 4.5 核心执行函数 ====================

    /**
     * 4.1.5.1 插件执行函数 - 处理用户请求并转发到AI大模型
     * @param {Object} formItemParams - 用户输入的表单参数
     * @param {Object} context - 飞书插件上下文
     * @returns {Promise<Object>} 处理结果的Promise对象
     */
    execute: async (formItemParams, context) => {
        /** 调试日志函数 */
        function debugLog(arg) {
            console.log(JSON.stringify({
                formItemParams,  // 用户输入的表单参数
                context,         // 执行上下文信息
                arg              // 具体的日志内容
            }));
        }

        try {
            // 记录函数开始执行
            debugLog({
                '===001 函数开始执行': {
                    timestamp: new Date().toISOString(),
                    inputParams: {
                        message: formItemParams.message ? '已提供' : '未提供',
                        system_prompt: formItemParams.system_prompt ? '已提供' : '未提供',
                        model: formItemParams.model ? '已提供' : '未提供',
                    }
                }
            });

            // ==================== 第一步：参数提取与验证 ====================

            // 提取用户输入参数（飞书框架会自动处理授权）
            const { model, message, system_prompt} = formItemParams;

            // 调用参数验证函数
            const validation = validateParams(formItemParams);
            if (!validation.isValid) {
                debugLog({
                    '===002 参数验证失败': validation.errorDetail
                });
                return createErrorResponse(validation.errorMessage);
            }

            // 记录参数验证成功
            debugLog({
                '===002 参数验证成功': {
                    messageLength: message ? message.length : 0,
                    systemPromptLength: system_prompt ? system_prompt.length : 0,
                    modelName: model || '未指定',
                    validationPassed: true
                }
            });

            // ==================== 第二步：构建请求数据 ====================

            // 构建标准化的API请求体（飞书框架会自动添加授权信息）
            const requestBody = buildRequestBody(formItemParams);

            // 记录请求体构建完成
            debugLog({
                '===003 请求体构建完成': {
                    model: requestBody.model,
                    hasMessage: !!requestBody.message,
                    hasSystemPrompt: !!requestBody.system_prompt,
                    requestBodySize: JSON.stringify(requestBody).length
                }
            });

            // 记录请求参数
            debugLog({
                '===003 发送请求参数': {
                    url: AI_SERVICE_URL,
                    model: requestBody.model,
                    system_prompt: requestBody.system_prompt,
                    hasMessage: !!requestBody.message,
                    requestBodySize: JSON.stringify(requestBody).length
                }
            });

            // ==================== 第三步：发送HTTP请求 ====================

            // 发送POST请求到外部AI大模型服务，使用授权机制
            const response = await context.fetch(
                AI_SERVICE_URL,
                {
                    method: 'POST',
                    headers: REQUEST_HEADERS, 
                    body: JSON.stringify(requestBody)
                },
                'aimaxhug_auth' // 使用授权ID，框架会自动添加Authorization头
            );

            // 记录HTTP请求发送后的响应状态
            debugLog({
                '===004 HTTP请求发送完成': {
                    status: response.status,
                    statusText: response.statusText,
                    ok: response.ok,
                    headers: Object.fromEntries(response.headers.entries())
                }
            });

            // ==================== 第四步：HTTP响应状态检查 ====================

            if (!response.ok) {
                const errorText = await response.text();
                let errorMessage = '';

                // 根据不同的HTTP状态码提供相应的错误处理建议
                switch (response.status) {
                    case 400:
                        errorMessage = '请求参数错误，请检查请求参数格式和必填字段';
                        break;
                    case 401:
                        errorMessage = '认证失败，请检查API Key是否正确';
                        break;
                    case 500:
                        errorMessage = '服务器内部错误，请查看错误信息或联系技术支持';
                        break;
                    default:
                        errorMessage = `服务请求失败：${response.status} ${response.statusText}`;
                        break;
                }

                // 如果服务端返回了具体错误信息，添加到错误消息中
                if (errorText) {
                    errorMessage += `\n详细信息：${errorText}`;
                }

                debugLog({
                    '===005 HTTP请求失败': {
                        status: response.status,
                        statusText: response.statusText,
                        errorText: errorText,
                        processedMessage: errorMessage
                    }
                });

                return {
                    code: FieldCode.Error,
                    data: `❌ 错误：${errorMessage}`
                };
            }

            // ====================  第五步：解析JSON响应 ====================

            const result = await response.json();

            // 记录响应结果
            debugLog({
                '===006 接收响应结果': {
                    resultType: typeof result,
                    hasStatus: 'status' in result,
                    status: result?.status,
                    hasData: 'data' in result && !!result.data,
                    responseSize: JSON.stringify(result).length
                }
            });

            // ==================== 第六步：响应数据验证 ====================

            // 验证响应数据格式
            if (!result || typeof result !== 'object') {
                const errorMessage = '服务器返回了无效的响应格式';

                debugLog({
                    '===007 响应格式错误': {
                        resultType: typeof result,
                        errorMessage: errorMessage
                    }
                });
                return createErrorResponse(errorMessage);
            }

            // ==================== 第七步：后端状态码检查（统一200响应） ====================

            // 检查后端API响应格式（参考Example.js的处理方式）
            if (result && typeof result === 'object') {
                // 检查是否为后端API标准响应格式：{status: number, data: {...}}
                if (typeof result.status === 'number') {
                    // 后端统一响应200状态码作为成功响应
                    if (result.status === 200 &&
                        result.data &&
                        typeof result.data === 'object') {
                        // 成功响应，继续处理
                        debugLog({
                            '===008 后端200状态码成功响应': {
                                status: result.status,
                                hasData: !!result.data,
                                dataType: typeof result.data
                            }
                        });
                    } else {
                        // 处理非200状态码的错误响应
                        let errorMessage = '服务处理失败';

                        // 尝试提取错误信息
                        if (result.data && typeof result.data === 'object') {
                            if (result.data.output_result && typeof result.data.output_result === 'string') {
                                errorMessage = result.data.output_result;
                            } else if (result.data.error && typeof result.data.error === 'string') {
                                errorMessage = result.data.error;
                            }
                        }

                        // 添加状态码信息
                        errorMessage += `（状态码: ${result.status}）`;

                        debugLog({
                            '===009 后端非200状态码': {
                                status: result.status,
                                errorMessage: errorMessage,
                                hasData: !!result.data,
                                hasOutputResult: !!(result.data?.output_result),
                                hasError: !!(result.data?.error) 
                            }
                        });

                        return createErrorResponse(errorMessage);
                    }
                }
            }


            // ==================== 第八步：提取响应数据 ====================

            // 使用工具函数安全提取响应数据
            const { aiContent } = extractResponseData(result);

            // 记录数据提取结果
            debugLog({
                '===010 响应数据提取完成': {
                    aiContentLength: aiContent ? aiContent.length : 0,
                    aiContentPreview: aiContent ? aiContent.substring(0, 100) + '...' : '无内容',
                    extractionSuccess: !!aiContent
                }
            });

            // ==================== 第九步：返回成功结果 ====================

            // 记录成功返回
            debugLog({
                '===011 成功返回结果': {
                    code: FieldCode.Success,
                    dataLength: aiContent ? aiContent.length : 0,
                    timestamp: new Date().toISOString()
                }
            });

            return {
                code: FieldCode.Success,
                data: aiContent                             // 直接返回AI大模型回答内容（字符串）
            };

        } catch (error) {
            // ==================== 异常处理区域 ====================

            debugLog({
                '===012 执行异常': {
                    errorName: error.name,
                    errorMessage: error.message,
                    errorStack: error.stack
                }
            });

            // 根据错误类型返回不同的错误信息
            if (error.name === 'TypeError' && error.message.includes('fetch')) {
                return createErrorResponse(`网络连接失败: ${error.message}`);
            }

            // 专门处理FetchError类型的网络超时错误
            if (error.name === 'FetchError') {
                if (error.message.includes('ETIMEDOUT')) {
                    return createErrorResponse(`网络请求超时: ${error.message}`);
                }
                return createErrorResponse(`网络请求失败: ${error.message}`);
            }

            if (error.name === 'SyntaxError') {
                return createErrorResponse(`响应解析失败: ${error.message}`);
            }

            // 通用错误处理
            return createErrorResponse(`服务内部错误: ${error.message || '未知错误'}`);
        }
    },
});

// ==================== 5. 模块导出区域 ====================

/**
 * 5.1 导出配置好的basekit实例
 * 供飞书插件系统调用
 */
module.exports = basekit;
