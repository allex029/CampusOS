import { Chat } from '../models/Chat.js';
import { Message } from '../models/Message.js';
import { Errors } from '../utils/AppError.js';
import { parsePagination, sendPaginated } from '../utils/pagination.js';
import {
  answerQuestion,
  normalizeScope,
  verifyDocumentOwnership,
  verifySubjectOwnership,
} from '../services/rag.service.js';

export async function askQuestion(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const { chatId, question } = req.body;
    const scope = normalizeScope(req.body.scope);

    if (scope.type === 'subject') {
      await verifySubjectOwnership(userId, scope.subjectId);
    } else if (scope.type === 'document') {
      await verifyDocumentOwnership(userId, scope.documentId);
    }

    const result = await answerQuestion({
      user: req.user,
      chatId,
      question,
      scope,
    });

    return res.status(200).json({
      data: {
        chatId: result.chatId,
        message: result.message.toJSON(),
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function listChats(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const queryParams = req.validatedQuery ?? req.query;
    const { page, limit, skip, sort } = parsePagination(queryParams, {
      allowedSortBy: ['updatedAt', 'createdAt', 'title'],
      defaultSortBy: 'updatedAt',
      defaultSortOrder: -1,
    });

    const filter = { userId };
    const [chats, total] = await Promise.all([
      Chat.find(filter).sort(sort).skip(skip).limit(limit),
      Chat.countDocuments(filter),
    ]);

    return sendPaginated(
      res,
      chats.map((c) => c.toJSON()),
      page,
      limit,
      total,
    );
  } catch (err) {
    return next(err);
  }
}

export async function getChat(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const chat = await Chat.findOne({ _id: req.params.id, userId });
    if (!chat) {
      throw Errors.notFound('Chat not found.');
    }

    const messages = await Message.find({ chatId: chat._id, userId }).sort({ createdAt: 1 });

    return res.status(200).json({
      data: {
        chat: chat.toJSON(),
        messages: messages.map((m) => m.toJSON()),
      },
    });
  } catch (err) {
    return next(err);
  }
}
